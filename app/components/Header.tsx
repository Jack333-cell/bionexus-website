"use client";

import Link from "next/link";
import { useState } from "react";
import Logo from "./Logo";
import { nav } from "../lib/site";

export default function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="container nav">
        <Link href="/" className="brand" aria-label="BioNexus home">
          <Logo />
          <span>Bio<b>Nexus</b></span>
        </Link>
        <nav className={`nav-links ${open ? "open" : ""}`} onClick={() => setOpen(false)}>
          {nav.map((n) => (
            <Link key={n.href} href={n.href}>{n.label}</Link>
          ))}
          <Link href="/#waitlist" className="btn btn-primary btn-sm">Join early access</Link>
        </nav>
        <button className="menu-toggle" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"}
        </button>
      </div>
    </header>
  );
}
