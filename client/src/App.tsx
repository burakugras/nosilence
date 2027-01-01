// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Brand } from './ui/Brand'
import { forgetDrafts } from './communities/drafts'
import { letPageGo } from './communities/onTheWay'
import { forgetBios } from './social/bios'
import { forgetKept } from './data/memoryCache'
import { PatternBand } from './ui/PatternBand'
import { startSounds } from './sounds/sounds'
import { followFriends } from './social/friendsStore'
import { followSaved } from './saved/savedStore'
import { followReminders } from './reminders/remindersStore'
import { followScheduled } from './scheduled/scheduledStore'
import { followConversationTyping } from './typing/typingStore'
import { followGoneMessages } from './data/goneMessages'
import { onSessionEnd } from './gateway/phoenixGateway'
import { onDeepLink } from './platform'
import { inviteToken } from './communities/inviteLink'
import { SignedOutInvite } from './communities/InviteCard'
import { pendingInvite, rememberInvite, takeInvite } from './communities/pendingInvite'
import { followLevels } from './notifications/levels'
import { followPins } from './sidebarPins/pinsStore'
import { startIdleWatch } from './presence/idle'
import { startGames } from './games/games'
import { clearMyProfile, setMyProfile } from './presence/myProfile'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CompleteSignupForm, CompleteSignupPage } from './accounts/CompleteSignupPage'
import { ConfirmPage } from './accounts/ConfirmPage'
import { setPendingDesktopSignup, usePendingDesktopSignup } from './accounts/desktopSignup'
import { LoginPage } from './accounts/LoginPage'
import { rememberSignedIn, wasSignedIn } from './accounts/signedInHere'
import { startOver } from './accounts/startOver'
import { TwoFactorPage } from './accounts/TwoFactorPage'
import { usePendingTwoFactor } from './accounts/twoFactorStep'
import { ForgotPasswordPage, ResetPasswordPage } from './accounts/PasswordResetPages'
import {
  CancelTwoFactorRecoveryPage,
  ConfirmTwoFactorRecoveryPage,
} from './accounts/TwoFactorRecoveryPages'
import { RegisterPage } from './accounts/RegisterPage'
import { currentUser, signOut, type User } from './api/accounts'
import { followCommunities } from './communities/communityList'
import { accountKeys, checkKeys, forgetKeys, useAccountKeys } from './keys/accountKeys'
import { followConversationKeys } from './keys/conversationKeys'
import { forgetKeyrings } from './keys/groupKeys'
import { KeyGate } from './keys/KeyGate'
import { onUserEvent, startUserLive } from './gateway/userLive'
import { AppLayout } from './layout/AppLayout'
import { startMessageNotifications } from './notifications/notifications'
import { clearSessionToken, isDesktop } from './platform'
import { navigate, useLocation } from './router'
import { closeDialog, openUserSettings, useOpenDialog } from './settings/settingsDialog'
import { UserSettingsDialog } from './parts'
import { ChooseUsernamePage } from './social/ChooseUsernamePage'
import { followConversations } from './social/conversationsStore'
import { setCallsUser } from './voice/conversationCalls'
import { checkOnStart } from './updates/updates'
import { UpdateBanner, UpdateCorner } from './updates/UpdateViews'
import { DialogGuard, PartGuard } from './ui/Guard'
import { StartFrame } from './layout/StartFrame'
import { LoadFailed } from './ui/LoadFailed'
import { ActiveCall } from './voice/ActiveCall'
import { ReadyKeeper } from './voice/ReadyKeeper'
import { endCall } from './voice/call'
import { saveLocale } from './api/profile'
import { currentLanguage, setLanguage } from './i18n'
import { isLanguage } from './i18n/languages'

type Props = {
  loadUser?: () => Promise<User | null>
}

export default function App({ loadUser = currentUser }: Props) {
  const { t } = useTranslation()
  // undefined while loading, null when signed out
  const [user, setUser] = useState<User | null>()
  const { path, params } = useLocation()
  const desktopSignup = usePendingDesktopSignup()
  const pendingTwoFactor = usePendingTwoFactor()
  const dialog = useOpenDialog()

  // Not having heard who is signed in is not "nobody" (ADR 0185).
  const [unheard, setUnheard] = useState(false)
  // What to draw until then: the app's frame, or the sign-in page (ADR 0188).
  const [expected] = useState(wasSignedIn)
  const load = useCallback(() => {
    loadUser()
      .then((u) => {
        setUser(u)
        setUnheard(false)
      })
      .catch(() => setUnheard(true))
  }, [loadUser])
  useEffect(load, [load])

  // Desktop: look for updates, signed in or not (ADR 0014).
  useEffect(checkOnStart, [])
  // Desktop: a nosilence:// invite link opens the invite, which still asks
  // before joining (ADR 0018). Signed out, it continues after signing in.
  useEffect(
    () =>
      onDeepLink((url) => {
        const token = inviteToken(url)
        if (token) navigate(`/invite?token=${encodeURIComponent(token)}`)
      }),
    [],
  )

  // The user's own live topic (friends, conversations; ADR 0015), the lists
  // behind the unread badges, and on the desktop notifications for others'
  // messages (ADR 0014). Listeners attach before the topic delivers anything.
  const userId = user?.id
  // The user's own picture and status (ADR 0017), and idle on the live connections.
  useEffect(() => {
    if (user) setMyProfile(user)
    else clearMyProfile()
  }, [user])
  // The name, the language or another setting changed on another device
  // (ADR 0195), or may have while this one was not connected.
  const joinedBefore = useRef(false)
  useEffect(() => {
    if (!userId) return
    joinedBefore.current = false
    let active = true
    const stop = onUserEvent((event) => {
      const back = event === 'joined' && joinedBefore.current
      if (event === 'joined') joinedBefore.current = true
      if (event !== 'account_changed' && !back) return
      loadUser().then(
        // Signed out meanwhile: the end of the session says so.
        (u) => active && u?.id === userId && setUser(u),
        () => undefined,
      )
    })
    return () => {
      active = false
      stop()
    }
  }, [userId, loadUser])
  // The account's language wins on every device (ADR 0084); an account without
  // one takes the one in use here (the device's own, or the one picked).
  const accountLocale = user?.locale
  useEffect(() => {
    if (!userId) return
    if (isLanguage(accountLocale)) {
      if (accountLocale !== currentLanguage()) void setLanguage(accountLocale)
    } else {
      saveLocale(currentLanguage()).then(setUser, () => {})
    }
  }, [userId, accountLocale])
  useEffect(() => (userId ? startIdleWatch() : undefined), [userId])
  // The game being played, on the desktop app (ADR 0117).
  useEffect(() => (userId ? startGames() : undefined), [userId])
  useEffect(() => (userId ? followLevels() : undefined), [userId])
  useEffect(() => (userId ? followPins() : undefined), [userId])
  useEffect(() => (userId ? followFriends() : undefined), [userId])
  useEffect(() => (userId ? followSaved() : undefined), [userId])
  useEffect(() => (userId ? followReminders() : undefined), [userId])
  useEffect(() => (userId ? followScheduled() : undefined), [userId])
  useEffect(() => (userId ? followConversationTyping() : undefined), [userId])
  // Interaction sounds (ADR 0020).
  useEffect(() => (userId ? startSounds(userId) : undefined), [userId])
  useEffect(() => (userId ? startMessageNotifications(userId) : undefined), [userId])
  useEffect(() => (userId ? followConversations() : undefined), [userId])
  // Calls ringing are worded for the signed-in user (ADR 0110).
  useEffect(() => setCallsUser(userId ?? undefined), [userId])
  useEffect(() => (userId ? followConversationKeys() : undefined), [userId])
  useEffect(() => (userId ? followCommunities() : undefined), [userId])
  useEffect(() => (userId ? followGoneMessages() : undefined), [userId])
  useEffect(() => (userId ? startUserLive(userId) : undefined), [userId])
  // The account's keys on this device (ADR 0029): opened at sign-in, or asked for.
  const keys = useAccountKeys()
  useEffect(() => {
    // A password sign-in has opened them already; otherwise find out what is needed.
    if (user && accountKeys()?.userId !== user.id) void checkKeys(user)
    // Only when the account changes; the key screen drives the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  // Signed out (or the session ended): the call ends with it.
  useEffect(() => {
    if (!userId) endCall()
  }, [userId])

  // Old addresses of the settings and account pages open the settings window.
  const signedIn = !!user?.username
  useEffect(() => {
    if (user !== undefined) rememberSignedIn(signedIn)
  }, [user, signedIn])

  // An invite opened while signed out is kept for this tab and opens once the
  // account is ready: after signing in, signing up or Google (ADR 0077).
  const inviteParam = path === '/invite' ? params.get('token') : null
  useEffect(() => {
    if (user === null && inviteParam) rememberInvite(inviteParam)
  }, [user, inviteParam])
  useEffect(() => {
    if (!signedIn) return
    const token = takeInvite()
    if (token && token !== inviteParam)
      navigate(`/invite?token=${encodeURIComponent(token)}`, { replace: true })
    // Once, as the account becomes ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn])
  useEffect(() => {
    if (!signedIn || (path !== '/settings' && path !== '/account')) return
    openUserSettings(path === '/account' ? 'account' : 'voice')
    navigate('/', { replace: true })
  }, [signedIn, path])

  // Nothing of the account stays on the device: its keys, what was kept in
  // memory (decrypted messages among it), and the page itself (ADR 0192).
  const leave = useCallback(async () => {
    // A browser that keeps nothing has none to forget.
    if (userId) await forgetKeys(userId).catch(() => {})
    forgetKeyrings()
    forgetKept()
    forgetDrafts()
    letPageGo()
    forgetBios()
    rememberSignedIn(false)
    setUser(null)
    // A fresh start: the next account begins at its own home (ADR 0096).
    startOver('/login')
  }, [userId])
  async function onSignOut() {
    await signOut()
    await leave()
  }
  // Signed out from another device, or someone else signed in from another tab:
  // the same here, without being asked.
  useEffect(() => {
    if (!userId) return
    return onSessionEnd(userId, () => {
      if (isDesktop) void clearSessionToken()
      void leave()
    })
  }, [userId, leave])

  // Links from emails work whether or not the user is signed in.
  if (path === '/confirm')
    return (
      <AuthLayout>
        <ConfirmPage
          token={params.get('token')}
          // Someone is signed in here already: their app stays as it is.
          onSignedIn={
            user
              ? undefined
              : (signedInUser) => {
                  setUser(signedInUser)
                  navigate('/', { replace: true })
                }
          }
        />
      </AuthLayout>
    )
  if (path === '/reset-password')
    return (
      <AuthLayout>
        <ResetPasswordPage token={params.get('token')} />
      </AuthLayout>
    )
  if (path === '/recover-two-factor')
    return (
      <AuthLayout>
        <ConfirmTwoFactorRecoveryPage token={params.get('token')} />
      </AuthLayout>
    )
  if (path === '/cancel-two-factor-recovery')
    return (
      <AuthLayout>
        <CancelTwoFactorRecoveryPage token={params.get('token')} />
      </AuthLayout>
    )

  const starting = (waitingFor: string, failed?: ReactNode) => (
    <div className="app-root">
      {isDesktop && <UpdateBanner />}
      <StartFrame path={path} params={params} waitingFor={waitingFor} failed={failed} />
    </div>
  )

  if (user === undefined && expected)
    return starting(t('layout.connecting'), unheard && <LoadFailed again={load} />)

  if (user === undefined)
    return (
      <AuthLayout>
        {unheard ? <LoadFailed again={load} /> : <p role="status">{t('ui.loading')}</p>}
      </AuthLayout>
    )

  if (user === null) {
    const onSignedIn = (signedInUser: User) => {
      setUser(signedInUser)
      // An invite link opened while signed out continues after signing in.
      if (path !== '/invite') navigate('/', { replace: true })
    }
    // The web's Google sign-in comes back to /login?step=code (its ticket is a cookie).
    const twoFactor = pendingTwoFactor ?? (params.get('step') === 'code' ? {} : null)
    const page = twoFactor ? (
      <TwoFactorPage pending={twoFactor} onSignedIn={onSignedIn} />
    ) : desktopSignup ? (
      <CompleteSignupForm
        pending={desktopSignup.signup}
        complete={async (name, adult) => {
          const created = await desktopSignup.complete(name, adult)
          setPendingDesktopSignup(null)
          onSignedIn(created)
        }}
        onCancel={() => setPendingDesktopSignup(null)}
      />
    ) : path === '/complete-signup' ? (
      <CompleteSignupPage onSignedIn={onSignedIn} />
    ) : path === '/register' ? (
      <RegisterPage onSignedIn={onSignedIn} />
    ) : path === '/forgot-password' ? (
      <ForgotPasswordPage />
    ) : (
      <LoginPage onSignedIn={onSignedIn} googleError={params.get('error')} />
    )
    // Who invites them, above signing in or up (ADR 0077).
    const invite =
      !twoFactor && !desktopSignup && path !== '/complete-signup' && path !== '/forgot-password'
        ? (inviteParam ?? pendingInvite())
        : null
    return (
      <AuthLayout>
        {invite && <SignedOutInvite token={invite} />}
        {page}
      </AuthLayout>
    )
  }

  // This device gets the account's keys first: vault or escrow (ADR 0029, 0032).
  if (keys.status !== 'ready' || accountKeys()?.userId !== user.id) {
    const gate = <KeyGate user={user} onSignOut={() => void onSignOut()} />
    // A new account is still signing up: its username comes next.
    if (!user.username) return <AuthLayout>{gate}</AuthLayout>
    return starting(t('keys.openingYourMessages'), keys.status === 'failed' && gate)
  }

  // Everyone picks a unique username once, before anything else (ADR 0015).
  if (!user.username)
    return (
      <AuthLayout>
        <ChooseUsernamePage user={user} onDone={setUser} />
        <p>
          <button type="button" className="link-button" onClick={() => void onSignOut()}>
            {t('accounts.signOut')}
          </button>
        </p>
      </AuthLayout>
    )

  return (
    <div className="app-root">
      {isDesktop && <UpdateBanner />}
      {/* A page that fails leaves the call below as it is (ADR 0183). */}
      <PartGuard resetKey={path} whole>
        <AppLayout user={user} path={path} params={params} />
      </PartGuard>
      {/* The call belongs to the app, not a page, so moving around keeps it. */}
      <ActiveCall />
      <ReadyKeeper key={user.id} userId={user.id} />
      {dialog?.kind === 'user' && (
        <DialogGuard close={closeDialog}>
          <UserSettingsDialog
            section={dialog.section}
            user={user}
            onUserChange={setUser}
            onSignOut={() => void onSignOut()}
            onDeleted={() => void leave()}
          />
        </DialogGuard>
      )}
    </div>
  )
}

/**
 * Signed out (ADR 0055): the form on one side, the pattern band on the other
 * with what Nosilence is. Narrow windows keep the form and a strip of band.
 */
function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="app-root">
      {isDesktop && <UpdateBanner />}
      <main className="auth-page">
        <div className="auth-form">
          <Brand as="h1" />
          <div className="auth-card">{children}</div>
          <p className="auth-foot">{t('auth.layout.foot')}</p>
        </div>
        <aside className="auth-art" aria-label={t('auth.layout.about')}>
          <PatternBand />
          <div className="auth-pitch">
            <span className="auth-live" aria-hidden="true">
              <span /> {t('auth.layout.live')}
            </span>
            <p className="auth-title">{t('auth.layout.title')}</p>
            <ul>
              <li>{t('auth.layout.rooms')}</li>
              <li>{t('auth.layout.sealed')}</li>
              <li>{t('auth.layout.communities')}</li>
            </ul>
          </div>
        </aside>
        {isDesktop && <UpdateCorner />}
      </main>
    </div>
  )
}
