'use client'

import { Widget } from '../../ui'

const FRIENDS = [
  { game: 'Counter-Strike 2', img: '/assets/cs2.png', tint: '#c9761a', people: [['neonwolf', '#4d7bff'], ['kairo', '#f0504f'], ['tessa_gg', '#2fc4a8']] },
  { game: "Baldur's Gate 3", img: null, tint: '#3b4f8a', people: [['ollie', '#f2b53a'], ['drift', '#8a6bff']] },
  { game: 'Elden Ring', img: null, tint: '#8a6a2a', people: [['NovaFrag', '#3fd07a']] },
]

export function FriendsWidget() {
  return (
    <Widget className="@container flex flex-col px-[22px] pb-[20px] pt-[22px]">
      <div className="flex flex-wrap items-center gap-[10px]">
        <h2 className="text-[26px] font-bold">Friends</h2>
        <span className="rounded-[10px] bg-[#3fd07a]/15 px-[10px] py-[4px] text-[13px] font-semibold text-[#3fd07a]">
          6 in game · 2 online
        </span>
      </div>
      <div className="tc-noscroll mt-[14px] flex min-h-0 flex-1 flex-col gap-[12px] overflow-y-auto">
        {FRIENDS.map((g) => (
          <div key={g.game} className="shrink-0 overflow-hidden rounded-[20px] bg-[#1a1b21]">
            <div
              className="relative h-[68px] px-[16px] pt-[34px] text-[19px] font-bold"
              style={{ background: `linear-gradient(135deg, ${g.tint}, #14151a)` }}
            >
              {g.img && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={g.img} alt="" className="absolute inset-0 size-full object-cover opacity-45" />
              )}
              <span className="relative truncate">{g.game}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-[14px] gap-y-[10px] p-[14px] @max-[620px]:grid-cols-1">
              {g.people.map(([name, color]) => (
                <div key={name} className="flex items-center gap-[12px]">
                  <span
                    className="flex size-[44px] items-center justify-center rounded-full border-[3px] border-[#3fd07a] text-[17px] font-bold"
                    style={{ background: color }}
                  >
                    {name[0].toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-[18px] font-semibold">{name}</div>
                    <div className="text-[13px] text-white/40">In game</div>
                  </div>
                  <button type="button" className="rounded-full bg-[#2f86ff] px-[18px] py-[7px] text-[15px] font-bold">
                    Join
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Widget>
  )
}
