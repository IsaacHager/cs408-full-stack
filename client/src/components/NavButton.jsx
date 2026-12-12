import { NavLink } from 'react-router-dom';

function NavButton({ to, icon, label }) {
  return (
    <div className="navbutton flex-1 md:flex-none md:w-full">
      <NavLink
        to={to}
        aria-label={label}
        title={label}
        className={({ isActive }) =>
          `flex flex-col items-center justify-center text-xs md:text-sm text-center py-3 px-1 md:py-2.5 md:px-2 transition-colors ${
            isActive
              ? "bg-slate-700 text-white shadow-[inset_0_3px_6px_rgba(0,0,0,0.65)]"
              : "text-slate-300 hover:bg-slate-700"
          }`
        }
      >
        <img
          src={icon}
          className="w-5 h-5 md:w-7 md:h-7 object-contain invert"
          alt={label}
        />
        <span className="hidden md:block mt-1 leading-tight">{label}</span>
      </NavLink>
    </div>
  );
}

export default NavButton;