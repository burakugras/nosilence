// SPDX-License-Identifier: AGPL-3.0-only
import { Trans } from 'react-i18next'
import { useEffect, useState } from 'react'
import { listOffers, type OwnershipOffer } from '../api/communities'
import { Link } from '../components/Link'
import { useUserEvents } from '../gateway/userLive'

/** Home: communities someone offered the user to own (ADR 0012); answered on the community. */
export function OwnershipOffers() {
  const [offers, setOffers] = useState<OwnershipOffer[]>([])

  const load = () => {
    listOffers()
      .then(setOffers)
      // Not heard: what is shown stays until there is an answer (ADR 0185).
      .catch(() => undefined)
  }
  useEffect(load, [])
  // Offered, withdrawn or answered while Home is open (ADR 0215).
  useUserEvents((event) => {
    if (event === 'offers_changed' || event === 'joined') load()
  })

  return (
    <>
      {offers.map((o) => (
        <p key={o.id} className="banner" role="status">
          <Trans
            i18nKey="communities.offeredOwnershipOpen"
            values={{ name: o.community.name }}
            // Not `link`: that is an empty HTML tag, so the words would fall outside.
            components={{ go: <Link to={`/c/${o.community.id}`}>{null}</Link> }}
          />
        </p>
      ))}
    </>
  )
}
