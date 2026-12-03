"use client";

import AdminShell from "@/components/AdminShell";
import BankSetBuilder from "@/components/BankSetBuilder";

export default function AdminQuizPage() {
  return <AdminShell title="Quiz builder" subtitle="Pick questions from the question bank by subject and chapter (or a random set) and publish a short timed quiz.">
    <BankSetBuilder kind="quiz" />
  </AdminShell>;
}
