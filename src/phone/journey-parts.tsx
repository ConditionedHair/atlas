// Public transport pieces shared by the plan and the running trip.

import type { JourneyOption, JourneyPart } from '../transit/text'

interface JourneyListProps {
  options: JourneyOption[]
  chosen: number
  onChoose: (index: number) => void
}

export function JourneyList({ options, chosen, onChoose }: JourneyListProps) {
  if (!options.length) return null
  return (
    <div class="routes" role="group" aria-label="Journeys">
      {options.map((option, index) => (
        <button key={index} type="button" class="route journey" aria-pressed={index === chosen} onClick={() => onChoose(index)}>
          <strong>{option.times}</strong>
          <span>{option.duration}</span>
          <small>{option.status}</small>
          <span class="summary">{option.summary}</span>
        </button>
      ))}
    </div>
  )
}

export function JourneyParts({ parts }: { parts: JourneyPart[] }) {
  if (!parts.length) return null
  return (
    <ol class="journey-parts" aria-label="Steps">
      {parts.map((part, index) => (
        <li key={index}>
          <strong>{part.title}</strong>
          <span>{part.detail}</span>
          {part.times && <span>{part.times}</span>}
        </li>
      ))}
    </ol>
  )
}

/** Their licence (CC BY) asks for it. */
export function TransitCredit() {
  return (
    <p class="note credits">
      <a href="https://opendata.transport.nsw.gov.au" target="_blank" rel="noopener">Transport for NSW</a>
    </p>
  )
}
