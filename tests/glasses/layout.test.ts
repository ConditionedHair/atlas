import { CreateStartUpPageContainer, validateEvenHubPageContainer } from '@evenrealities/even_hub_sdk'
import { describe, expect, it } from 'vitest'
import { CONTAINERS, STRIP_TOP, buildPage } from '../../src/glasses/layout'

describe('buildPage', () => {
  const page = buildPage([], 'road', 'debug')

  it('is a page the SDK accepts', () => {
    expect(validateEvenHubPageContainer(new CreateStartUpPageContainer(page))).toMatchObject({ valid: true })
  })
  it('puts the two halves of the map side by side in the bottom half', () => {
    const boxOf = (id: number) => {
      const image = page.imageObject.find(candidate => candidate.containerID === id)
      return [image?.xPosition, image?.yPosition, image?.width, image?.height]
    }
    expect(boxOf(CONTAINERS.mapLeft.id)).toEqual([0, STRIP_TOP, 288, 144])
    expect(boxOf(CONTAINERS.mapRight.id)).toEqual([288, STRIP_TOP, 288, 144])
  })
})
