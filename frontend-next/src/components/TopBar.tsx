"use client";

import { Icon } from "@/lib/icons";

export function TopBar({ userName }: { userName: string }) {
  return (
    <header className="topbar">
      <nav className="toplinks" aria-label="Account links">
        <a href="#" data-action="modern">Modern Web Client</a>
        <a href="#" data-action="changePassword">Change Password</a>
        <a role="link" tabIndex={0} data-action="help">Help</a>
        <a href="javascript:;" data-action="signout">Sign Out</a>
      </nav>
      <div className="topbar__main">
        <a className="topbar__logo" href="#" aria-label="Wave Webmail">
          <img src="/assets/wave-logo.svg" alt="Wave Webmail" width={193} height={64} />
        </a>
        <form className="searchbar" role="search">
          <button className="searchbar__menu" type="button" title="Search Mail" aria-haspopup="true">
            <span className="searchbar__menu-label">Mail</span>
            <span className="searchbar__menu-icon"><Icon name="search" /></span>
            <span className="searchbar__menu-arrow"><Icon name="chevronDown" /></span>
          </button>
          <input type="search" placeholder="Search" aria-label="Search mail" autoComplete="off" />
          <button className="searchbar__btn" type="submit" title="Search" aria-label="Search">
            <Icon name="search" />
          </button>
        </form>
        <div className="topbar__user">
          <span className="topbar__account" title="Account">
            <span>{userName}</span>
          </span>
        </div>
      </div>
    </header>
  );
}
