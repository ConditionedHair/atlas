// Draws the glass below the panels into the map itself: blurred and tinted dark
// like Apple's, bending the map a little at the edge, with a hairline of light.
// iPhones can't bend what is behind an element, and copying the map out of its
// canvas costs 70 ms a frame.

import type { CustomLayerInterface } from 'mapbox-gl'

/** In CSS px. */
export interface LensShape {
  /** corner radius */
  radius: number
  /** width of the edge that bends the map */
  rim: number
  /** how far inside the panel the outermost edge looks */
  refraction: number
  /** how much of the tint covers the map, 0 to 1 */
  tint: number
}

const BLUR_RADIUS = 7
/** The blurred map needs few pixels: one for this many CSS px. */
const BLUR_PIXEL = 2

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0, 0, 1);
}`

/** The whole map, blurred. */
const BLUR = `#version 300 es
precision highp float;
uniform sampler2D map;
uniform vec2 pixels, reach;
uniform float lod;
out vec4 color;
void main() {
  vec3 sum = vec3(0);
  float total = 0.0;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    vec2 offset = vec2(x, y) * 0.75;
    float weight = exp(-dot(offset, offset) / 2.0);
    sum += weight * textureLod(map, gl_FragCoord.xy / pixels + offset * reach, lod).rgb;
    total += weight;
  }
  vec3 seen = sum / total;
  float grey = dot(seen, vec3(0.213, 0.715, 0.072));
  color = vec4(clamp(mix(vec3(grey), seen, 1.5), 0.0, 1.0), 1); // glass makes colours richer
}`

/** One panel, in CSS px from the bottom left, as WebGL counts. */
const GLASS = `#version 300 es
precision highp float;
uniform sampler2D map;
uniform vec2 mapSize, origin, size;
uniform float radius, refraction, rim, scale, tint;
out vec4 color;

void main() {
  vec2 point = gl_FragCoord.xy / scale;
  vec2 centre = point - origin - size / 2.0;
  vec2 corner = abs(centre) - (size / 2.0 - radius);
  vec2 outward = min(corner.x, corner.y) > 0.0 ? normalize(corner) : corner.x > corner.y ? vec2(1, 0) : vec2(0, 1);
  outward *= sign(centre);
  float depth = radius - length(max(corner, 0.0)) - min(max(corner.x, corner.y), 0.0);

  // The rim is a quarter circle: the steeper, the further inside it looks.
  float slope = 1.0 - clamp(depth / rim, 0.0, 1.0);
  float shift = refraction * (1.0 - sqrt(1.0 - slope * slope));
  vec3 seen = texture(map, (point - outward * shift) / mapSize).rgb;

  seen = mix(seen, vec3(0.11, 0.11, 0.12), tint);

  // Light from the top left, leaving at the bottom right: a faint glow in the
  // edge and a hairline around it, brightest where they face the light.
  float facing = dot(outward, normalize(vec2(-1, 1)));
  float light = facing * facing;
  seen += 0.1 * light * slope * slope;
  seen = mix(seen, vec3(1), (0.14 + 0.56 * light) * (1.0 - smoothstep(0.5, 1.1, depth)));

  float inside = clamp(depth * scale + 0.5, 0.0, 1.0);
  color = vec4(seen * inside, inside);
}`

const lenses = new Map<HTMLElement, LensShape>()
let requestFrame: () => void = () => {}

/** Adds the panel's lens, or tells that it may have moved. */
export function setLens(panel: HTMLElement, shape: LensShape): void {
  lenses.set(panel, shape)
  requestFrame()
}

export function removeLens(panel: HTMLElement): void {
  lenses.delete(panel)
  requestFrame()
}

type Gl = WebGL2RenderingContext

function link(gl: Gl, fragment: string): WebGLProgram {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('no shader')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed')
  return program
}

/** A picture to draw into and read from. */
function createTarget(gl: Gl, mipmaps: boolean) {
  const texture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
  let width = 0
  let height = 0
  return {
    texture,
    framebuffer,
    resize(nextWidth: number, nextHeight: number): void {
      if (nextWidth === width && nextHeight === height) return
      width = nextWidth
      height = nextHeight
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    },
  }
}

function createPainter(gl: Gl) {
  const blur = link(gl, BLUR)
  const glass = link(gl, GLASS)
  const vertices = gl.createVertexArray()
  const half = createTarget(gl, true)
  const blurred = createTarget(gl, false)
  const inBlur = { pixels: gl.getUniformLocation(blur, 'pixels'), reach: gl.getUniformLocation(blur, 'reach'), lod: gl.getUniformLocation(blur, 'lod') }
  const inGlass = {
    mapSize: gl.getUniformLocation(glass, 'mapSize'), origin: gl.getUniformLocation(glass, 'origin'), size: gl.getUniformLocation(glass, 'size'),
    radius: gl.getUniformLocation(glass, 'radius'), refraction: gl.getUniformLocation(glass, 'refraction'), rim: gl.getUniformLocation(glass, 'rim'),
    scale: gl.getUniformLocation(glass, 'scale'), tint: gl.getUniformLocation(glass, 'tint'),
  }
  return (map: HTMLCanvasElement): void => {
    const mapBox = map.getBoundingClientRect()
    const { width, height } = map
    if (!mapBox.width || !lenses.size) return
    const scale = width / mapBox.width
    const halfWidth = Math.ceil(width / 2)
    const halfHeight = Math.ceil(height / 2)
    const blurWidth = Math.ceil(mapBox.width / BLUR_PIXEL)
    const blurHeight = Math.ceil(mapBox.height / BLUR_PIXEL)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindVertexArray(vertices)
    for (const off of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.BLEND]) gl.disable(off)
    gl.colorMask(true, true, true, true)

    half.resize(halfWidth, halfHeight)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, half.framebuffer)
    gl.blitFramebuffer(0, 0, width, height, 0, 0, halfWidth, halfHeight, gl.COLOR_BUFFER_BIT, gl.LINEAR)

    blurred.resize(blurWidth, blurHeight)
    gl.bindFramebuffer(gl.FRAMEBUFFER, blurred.framebuffer)
    gl.bindTexture(gl.TEXTURE_2D, half.texture)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.useProgram(blur)
    gl.viewport(0, 0, blurWidth, blurHeight)
    gl.uniform2f(inBlur.pixels, blurWidth, blurHeight)
    gl.uniform2f(inBlur.reach, BLUR_RADIUS / mapBox.width, BLUR_RADIUS / mapBox.height)
    // Texels about as wide as the gaps between the samples.
    gl.uniform1f(inBlur.lod, Math.log2((BLUR_RADIUS * 0.75 * scale) / 2))
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, blurred.texture)
    gl.useProgram(glass)
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform2f(inGlass.mapSize, mapBox.width, mapBox.height)
    gl.uniform1f(inGlass.scale, scale)
    for (const [panel, shape] of lenses) {
      const box = panel.getBoundingClientRect()
      const left = box.left - mapBox.left
      const bottom = mapBox.bottom - box.bottom
      gl.viewport(Math.floor(left * scale), Math.floor(bottom * scale), Math.ceil(box.width * scale) + 1, Math.ceil(box.height * scale) + 1)
      gl.uniform2f(inGlass.origin, left, bottom)
      gl.uniform2f(inGlass.size, box.width, box.height)
      gl.uniform1f(inGlass.radius, Math.min(shape.radius, box.width / 2, box.height / 2))
      gl.uniform1f(inGlass.refraction, shape.refraction)
      gl.uniform1f(inGlass.rim, shape.rim)
      gl.uniform1f(inGlass.tint, shape.tint)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      panel.dataset.lens = ''
    }
  }
}

/** The top layer of the map. Without it the panels are plain frosted glass (phone-page.css). */
export function createLensLayer(): CustomLayerInterface {
  let paint: ((map: HTMLCanvasElement) => void) | null = null
  return {
    id: 'glass',
    type: 'custom',
    onAdd(map, gl) {
      requestFrame = () => map.triggerRepaint()
      try {
        paint = createPainter(gl as Gl)
      } catch (error) {
        console.warn('Glass lens unavailable:', error)
      }
    },
    onRemove() {
      requestFrame = () => {}
      paint = null
    },
    render(gl) {
      paint?.(gl.canvas as HTMLCanvasElement)
    },
  }
}
