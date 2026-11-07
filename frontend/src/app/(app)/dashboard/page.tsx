"use client";
import { useAuth } from "@/lib/auth";
import { AdminDashboard } from "@/components/dashboards/AdminDashboard";
import { AccountantDashboard, FamilyDashboard, TeacherDashboard } from "@/components/dashboards/RoleDashboards";

export default function DashboardPage() {
  const { user } = useAuth();
  switch (user?.role) {
    case "PRINCIPAL": return <AdminDashboard principal />;
    case "TEACHER": return <TeacherDashboard />;
    case "ACCOUNTANT": return <AccountantDashboard />;
    case "PARENT": return <FamilyDashboard />;
    case "STUDENT": return <FamilyDashboard student />;
    default: return <AdminDashboard />;
  }
}
