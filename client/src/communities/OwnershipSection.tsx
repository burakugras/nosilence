// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  acceptOffer,
  cancelTransfer,
  declineOffer,
  getTransfer,
  listOffers,
  offerOwnership,
  type Member,
  type OwnershipOffer,
  type Role,
  type Transfer,
  type TransferState,
} from '../api/communities'
import { ApiError, isRefusal } from '../api/http'
import { FormMessage } from '../components/Field'
import { choosable } from './roles'
import { formatDateTime } from '../ui/dates'
import { useKeptState } from '../data/useKeptState'

const when = (iso: string) => formatDateTime(iso)

type Props = {
  community: { id: string; name: string }
  myRole: Role
  currentUserId: string
  members: Member[]
  /** Changes when the server says the transfer changed. */
  refreshKey: number
  /** The current user became owner. */
  onBecameOwner: () => void
  /**
   * `notices`: what members should know and the candidate's offer (above the
   * chat). `handover`: the owner's form (community settings). Both by default.
   */
  part?: 'notices' | 'handover'
}

/**
 * Handing a community over (ADR 0012): the owner's offer to up to three members,
 * the candidate's accept/decline, and what everyone else should know.
 */
export function OwnershipSection(props: Props) {
  const { t } = useTranslation()
  const { community, myRole, currentUserId, members, refreshKey, onBecameOwner, part } = props
  const notices = part !== 'handover'
  const handover = part !== 'notices'
  const [state, setState] = useKeptState<TransferState>(`transfer:${community.id}`)
  const transfer = state?.transfer
  const [known, setOffer] = useState<OwnershipOffer>()
  const offer = known?.community.id === community.id ? known : undefined
  const [message, setMessage] = useState<string>()

  const load = useCallback(() => {
    getTransfer(community.id)
      .then(setState)
      // Not having heard is not "no transfer": what is known stays (ADR 0185).
      .catch((e) => isRefusal(e) && setState(undefined))
    listOffers()
      .then((offers) => setOffer(offers.find((o) => o.community.id === community.id)))
      .catch((e) => isRefusal(e) && setOffer(undefined))
  }, [community.id, setState])

  useEffect(load, [load, refreshKey])

  const name = (id: string) =>
    members.find((m) => m.user_id === id)?.display_name ?? t('communities.aMember')

  async function answer(accept: boolean) {
    if (!offer) return
    setMessage(undefined)
    try {
      await (accept ? acceptOffer(offer.id) : declineOffer(offer.id))
      if (accept) onBecameOwner()
      load()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotAnswerTheOffer'))
    }
  }

  return (
    <>
      {notices && transfer?.status === 'deleting' && transfer.delete_at && (
        <p className="banner danger-banner" role="alert">
          {t('communities.nobodyTookOverThisCommunity', { value: when(transfer.delete_at) })}
        </p>
      )}
      {notices && transfer?.status === 'offered' && transfer.kind === 'account_deleted' && (
        <p className="banner" role="status">
          {t('communities.theOwnerDeletedTheirAccount')}
        </p>
      )}
      {notices && offer && (
        <div className="banner" role="alert">
          <p>
            <Trans
              i18nKey="communities.offeredOwnership"
              values={{ name: offer.community.name, deadline: when(offer.deadline) }}
              components={{ strong: <strong /> }}
            />
          </p>
          <button type="button" onClick={() => void answer(true)}>
            {t('communities.acceptOwnership')}
          </button>{' '}
          <button type="button" className="link-button" onClick={() => void answer(false)}>
            {t('communities.decline')}
          </button>
        </div>
      )}
      {handover && myRole === 'owner' && state && (
        <HandOver
          community={community}
          availableAt={state.handover_available_at}
          members={members.filter((m) => m.user_id !== currentUserId)}
          transfer={
            transfer?.kind === 'voluntary' && transfer.status === 'offered' ? transfer : null
          }
          name={name}
          onChanged={load}
        />
      )}
      {/* Above a channel (`notices`) there is no slot kept: it put an empty
          band over every channel's header (ADR 0101). */}
      <FormMessage text={message} reserve={handover} />
    </>
  )
}

function HandOver({
  community,
  availableAt,
  members,
  transfer,
  name,
  onChanged,
}: {
  community: { id: string; name: string }
  /** The end of the 7-day wait after taking over (null: can hand over now). */
  availableAt: string | null
  members: Member[]
  transfer: Transfer | null
  name: (id: string) => string
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [picks, setPicks] = useState(['', '', ''])
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState<string>()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const candidates = picks.filter(Boolean)
    if (candidates.length === 0) return setMessage(t('communities.chooseAtLeastOneMember'))
    if (new Set(candidates).size !== candidates.length)
      return setMessage(t('communities.chooseDifferentMembers'))
    if (confirm.trim() !== community.name)
      return setMessage(t('communities.typeTheCommunityNameExactly'))
    setMessage(undefined)
    try {
      await offerOwnership(community.id, candidates)
      setPicks(['', '', ''])
      setConfirm('')
      onChanged()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotMakeTheOffer'))
    }
  }

  async function withdraw() {
    setMessage(undefined)
    try {
      await cancelTransfer(community.id)
      onChanged()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotWithdrawTheOffer'))
    }
  }

  if (transfer) {
    const asked = transfer.candidates[transfer.current]
    return (
      <section aria-label={t('communities.handOver')}>
        <h3>{t('communities.handOverCommunity')}</h3>
        <p>
          <Trans
            i18nKey="communities.offeredTo"
            values={{
              name: name(asked),
              at: transfer.current + 1,
              of: transfer.candidates.length,
              deadline: when(transfer.deadline),
            }}
            components={{ strong: <strong /> }}
          />
        </p>
        <button type="button" className="link-button" onClick={() => void withdraw()}>
          {t('communities.withdrawTheOffer')}
        </button>
        <FormMessage text={message} reserve={false} />
      </section>
    )
  }

  if (availableAt) {
    return (
      <section aria-label={t('communities.handOver')}>
        <h3>{t('communities.handOverCommunity')}</h3>
        <p className="muted">{t('communities.handOverAgainAfter', { value: when(availableAt) })}</p>
      </section>
    )
  }

  return (
    <form
      className="stack-form"
      onSubmit={submit}
      noValidate
      aria-label={t('communities.handOverCommunity')}
    >
      <h3>{t('communities.handOverCommunity')}</h3>
      <p className="muted">{t('communities.chooseUpToThreeMembers')}</p>
      {picks.map((value, i) => (
        <label key={i} className="stack-label">
          {i === 0
            ? t('communities.firstChoice')
            : i === 1
              ? t('communities.secondChoice')
              : t('communities.thirdChoice')}
          <select
            value={value}
            onChange={(e) => setPicks((p) => p.map((v, j) => (j === i ? e.target.value : v)))}
          >
            <option value="">—</option>
            {choosable(members, picks, i).map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="stack-label">
        {t('communities.typeTheCommunityNameTo')}
        <input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <button type="submit">{t('communities.offerOwnership')}</button>
      <FormMessage text={message} />
    </form>
  )
}
