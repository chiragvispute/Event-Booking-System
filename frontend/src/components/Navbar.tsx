import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? "bg-bg-elevated text-white"
      : "text-zinc-400 hover:bg-bg-elevated hover:text-white"
  }`;

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };
  const homePath = user ? "/events" : "/";

  return (
    <header className="border-b border-white/10 bg-bg-surface">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8"
      >
        <NavLink
          to={homePath}
          className="font-display text-xl font-extrabold tracking-tight text-white"
        >
          Event Tickets
        </NavLink>

        {user ? (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <NavLink to="/events" className={linkClass}>
                Events
              </NavLink>
              <NavLink to="/my-bookings" className={linkClass}>
                My Bookings
              </NavLink>
              {user.role === "ADMIN" && (
                <NavLink to="/admin" className={linkClass}>
                  Admin
                </NavLink>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="max-w-40 truncate text-sm font-medium text-white">
                  {user.email}
                </p>
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold text-zinc-300 transition-colors hover:bg-bg-elevated hover:text-white"
              >
                Logout
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-lg border border-white/10 bg-bg-elevated px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-bg-surface"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              Get Started
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}
