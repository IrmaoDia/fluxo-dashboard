'use client'

import { useState } from 'react'
import { Check, UserRound } from 'lucide-react'
import avatars from '../../public/avatars/avatars.json'

export function AvatarPicker({
  value,
  onChange,
  disabled,
}: {
  value?: string
  onChange: (id: string) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="avatarPicker" disabled={disabled}>
      <legend>Escolha um avatar</legend>
      <div>
        {avatars.map(({ id, name, src }) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            <img src={src} alt="" width={88} height={88} />
            {name}
            {value === id && <Check aria-hidden="true" strokeWidth={3} />}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function AvatarSettings({
  current,
  photo,
  busy,
  onSave,
}: {
  current?: string
  photo: string
  busy: boolean
  onSave: (id: string) => void
}) {
  const [choice, select] = useState(current)
  const preview = avatars.find((a) => a.id === choice)
  const src = preview?.src || photo
  return (
    <div className="avatarLayout">
      <div className="avatarPreview">
        {src ? <img src={src} alt="Prévia do avatar" /> : <UserRound aria-hidden="true" />}
        <div>
          <small>{choice === current ? 'Perfil atual' : 'Prévia'}</small>
          <strong aria-live="polite">{preview?.name || (photo ? 'Foto pessoal' : 'Sem foto')}</strong>
          <button
            className="btn primary"
            type="button"
            disabled={!preview || current === choice || busy}
            onClick={() => preview && onSave(preview.id)}
          >
            Salvar avatar
          </button>
        </div>
      </div>
      <AvatarPicker value={choice} onChange={select} disabled={busy} />
    </div>
  )
}
