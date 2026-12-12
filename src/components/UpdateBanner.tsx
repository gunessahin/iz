import { useRegisterSW } from 'virtual:pwa-register/react'

export function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => { void registration.update() }, 60 * 60 * 1000)
    }
  })

  if (!needRefresh) return null
  return (
    <div className="update-banner" role="status" aria-live="polite">
      <span>Yeni sürüm hazır.</span>
      <button className="btn btn-sm btn-accent" onClick={() => { void updateServiceWorker(true) }}>
        Yenile
      </button>
    </div>
  )
}
