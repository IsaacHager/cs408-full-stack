import "./Sidebar.css";
import AccountButton from "./AccountButton";
import NavButton from "./NavButton";

function Sidebar() {
  return (
    <aside className="sidebar fixed bottom-0 left-0 right-0 z-40 h-16 flex flex-row items-center justify-between px-1 md:relative md:bottom-auto md:left-auto md:right-auto md:h-auto md:min-h-screen md:flex-col md:justify-between md:px-0 md:py-2 shrink-0">
      <div className="hidden md:block absolute left-0 -top-48 w-full h-48 bg-[#1b2229] pointer-events-none" />
      <div className="flex flex-row md:flex-col items-center justify-around w-full text-[11px] md:text-sm text-slate-300 font-medium text-center">
        <AccountButton />
        <hr className="hidden md:block w-full my-1 border-slate-700" />
        <NavButton to="/search" icon="/magnifying-glass-solid-full.svg" label="Search" />
        <NavButton to="/all-drafts" icon="/scroll-solid-full.svg" label="All Drafts" />
        <NavButton to="/todo" icon="/clipboard-list-solid-full.svg" label="ToDo List" />
        <NavButton to="/submission" icon="/paper-plane-solid-full.svg" label="Submit" />
        <NavButton to="/pinboard" icon="/thumbtack-solid-full.svg" label="Pinboard" />
        <div className="md:hidden flex-1">
          <NavButton to="/courses" icon="/graduation-cap-solid-full.svg" label="Courses" />
        </div>
      </div>
      <div className="hidden md:flex md:flex-col w-full text-sm text-slate-300 font-medium text-center">
        <NavButton to="/courses" icon="/graduation-cap-solid-full.svg" label="Courses" />
        <NavButton to="/" icon="/ellipsis-solid-full.svg" label="More" />
      </div>
    </aside>
  );
}

export default Sidebar;