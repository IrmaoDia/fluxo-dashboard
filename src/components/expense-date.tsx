'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { month, shift } from '@/lib/finance'

const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
const years = Array.from({ length: 300 }, (_, i) => 1900 + i)
const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const format = (d: string) => d.split('-').reverse().join('/')
const valid = (d: string) => d >= '1900-01-01' && d <= '2199-12-31'

export function ExpenseDate({
  initial,
  today,
  monthly,
}: {
  initial: string
  today: string
  monthly: boolean
}) {
  const [value, select] = useState(initial)
  const [cursor, move] = useState(initial)
  const [open, show] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const first = month(cursor)
  const start = shift(first, -new Date(first).getUTCDay())
  const year = Number(cursor.slice(0, 4))
  const index = Number(cursor.slice(5, 7)) - 1
  const label = monthly ? 'Competência' : 'Data do gasto'
  const step = monthly ? 12 : 1

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) show(false)
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      show(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])

  function choose(date: string) {
    select(date)
    show(false)
    trigger.current?.focus()
  }
  function navigate(delta: number) {
    const target = month(first, delta)
    const day = target.slice(0, 8) + cursor.slice(8)
    const last = shift(month(target, 1), -1)
    if (valid(target)) move(day > last ? last : day)
  }
  function arrow(e: KeyboardEvent) {
    const jumps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: monthly ? 3 : 7,
      ArrowUp: monthly ? -3 : -7,
    }
    const n = jumps[e.key]
    if (!n) return
    e.preventDefault()
    const next = monthly ? month(cursor, n) : shift(cursor, n)
    if (!valid(next)) return
    move(next)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLButtonElement>('[data-cursor=true]')?.focus(),
    )
  }

  return (
    <div
      className="expenseDate"
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) show(false)
      }}
    >
      <label htmlFor={id}>{label}</label>
      <input type="hidden" name="date" value={monthly ? value.slice(0, 7) : value} />
      <button
        type="button"
        id={id}
        className="dateTrigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id + '-picker' : undefined}
        onClick={() => {
          move(value)
          show(!open)
        }}
      >
        {monthly ? format(value).slice(3) : format(value)}
        <CalendarDays />
      </button>
      {open && (
        <div className="datePopover" id={id + '-picker'} role="dialog" aria-label={label}>
          <div className="dateHeader">
            <button
              type="button"
              aria-label={monthly ? 'Ano anterior' : 'Mês anterior'}
              disabled={!valid(month(first, -step))}
              onClick={() => navigate(-step)}
            >
              <ChevronLeft />
            </button>
            <div>
              {!monthly && (
                <span>
                  {months[index]} <ChevronDown />
                  <select
                    aria-label="Mês"
                    value={index}
                    onChange={(e) => navigate(Number(e.target.value) - index)}
                  >
                    {months.map((name, i) => (
                      <option key={name} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                </span>
              )}
              <span>
                {year}
                <select
                  aria-label="Ano"
                  value={year}
                  onChange={(e) => navigate((Number(e.target.value) - year) * 12)}
                >
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </span>
            </div>
            <button
              type="button"
              aria-label={monthly ? 'Próximo ano' : 'Próximo mês'}
              disabled={!valid(month(first, step))}
              onClick={() => navigate(step)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className={monthly ? 'dateGrid monthGrid' : 'dateGrid'} onKeyDown={arrow}>
            {!monthly && weekdays.map((w) => <small key={w}>{w}</small>)}
            {Array.from({ length: monthly ? 12 : 42 }, (_, i) => {
              const d = monthly ? month(first, i - index) : shift(start, i)
              const period = monthly ? month(value) : value
              const focused = monthly ? month(cursor) : cursor
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!valid(d)}
                  data-outside={!monthly && month(d) !== first}
                  data-cursor={d === focused}
                  tabIndex={d === focused ? 0 : -1}
                  aria-label={monthly ? months[i] + ' de ' + year : format(d)}
                  aria-current={d === (monthly ? month(today) : today) ? 'date' : undefined}
                  aria-pressed={d === period}
                  onClick={() => choose(d)}
                >
                  {monthly ? months[i].slice(0, 3) : Number(d.slice(8))}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
