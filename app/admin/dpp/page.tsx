"use client";

import AdminShell from "@/components/AdminShell";
import BankSetBuilder from "@/components/BankSetBuilder";

export default function AdminDppPage() {
  return <AdminShell title="DPP · Daily practice problems" subtitle="Publish a daily practice set. Students see DPPs by date, attempt them on the exam screen and get an instant result.">
    <BankSetBuilder kind="dpp" />
  </AdminShell>;
}
