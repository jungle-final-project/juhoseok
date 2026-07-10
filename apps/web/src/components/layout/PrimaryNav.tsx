import { NavLink } from 'react-router-dom';

export function PrimaryNav({ isAdmin = false, className = '' }: { isAdmin?: boolean; className?: string }) {
  const nav: Array<[string, string]> = [
    ['/', '홈'],
    ['/self-quote', '셀프 견적'],
    ['/parts', '전체 부품'],
    ['/builds/latest', '추천 결과'],
    ...(isAdmin ? [['/admin', '관리자'] as [string, string]] : [])
  ];

  return (
    <nav aria-label="주요 메뉴" className={className}>
      <div className="flex min-h-11 items-center gap-0.5 overflow-x-auto lg:justify-center">
        {nav.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `flex min-h-11 shrink-0 items-center border-b-2 px-3 text-xs transition focus:outline-none focus:ring-4 focus:ring-inset focus:ring-blue-100 xl:px-4 ${isActive ? 'border-brand-blue font-black text-commerce-ink' : 'border-transparent font-bold text-slate-600 hover:border-slate-300 hover:text-commerce-ink'}`}
          >
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
