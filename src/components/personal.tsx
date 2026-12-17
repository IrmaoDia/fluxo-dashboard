'use client'
import type { memberProfile } from '@/services/team'
import { brand } from '@/config/brand'
import { SignOut } from './access'
import { Logo } from './dashboard'

export function Personal({
  profile,
}: {
  profile: NonNullable<Awaited<ReturnType<typeof memberProfile>>>
}) {
  return (
    <main className="personal">
      <div className="toolbar">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        <SignOut />
      </div>
      <section className="card block">
        <div className="toolbar">
          <div>
            <h1>{profile.name}</h1>
            <span className="memberName">
              <Logo code={profile.code} />
              {profile.platform} · Outro
            </span>
          </div>
        </div>
        <p>
          Identificador do perfil · <b>{profile.id.slice(0, 8).toUpperCase()}</b>
        </p>
        <p>Seu cadastro foi concluído. O perfil Outro não tem acesso a gastos.</p>
      </section>
    </main>
  )
}
