"use client";
import { useState } from "react";
import { KeyRound, LogOut, Monitor, Smartphone } from "lucide-react";
import { useAuth, ROLE_LABEL } from "@/lib/auth";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Switch } from "@/components/ui";
import { ThemeSegment } from "@/components/layout/ThemeToggle";
import { useToast } from "@/components/ui/toast";

export default function ProfilePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [prefs, setPrefs] = useState({ email: true, sms: true, push: true, digest: false });
  if (!user) return null;
  return (
    <>
      <PageHeader title="My profile" subtitle="Account details, security and preferences" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-6 text-center">
          <Avatar name={user.name} size={96} className="mx-auto" />
          <p className="mt-4 font-display text-xl font-bold">{user.name}</p>
          <p className="text-sm text-muted">{user.email}</p>
          <div className="mt-3 flex justify-center gap-2"><Badge tone="primary">{ROLE_LABEL[user.role]}</Badge><Badge>{user.title}</Badge></div>
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Personal information" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Full name"><Input defaultValue={user.name} /></Field>
              <Field label="Email"><Input defaultValue={user.email} /></Field>
              <Field label="Phone"><Input defaultValue="+91 98220 00000" /></Field>
              <Field label="Preferred language"><Input defaultValue="English" /></Field>
              <div className="sm:col-span-2"><Button onClick={() => toast({ kind: "success", title: "Profile updated" })}>Save changes</Button></div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Appearance" subtitle="Choose light, dark, or follow your device" />
            <div className="max-w-sm p-5"><ThemeSegment /></div>
          </Card>
          <Card>
            <CardHeader title="Notifications" />
            <div className="divide-y px-5 pb-2">
              {([["email", "Email notifications"], ["sms", "SMS alerts"], ["push", "App push notifications"], ["digest", "Weekly summary digest"]] as const).map(([k, l]) => (
                <div key={k} className="flex items-center justify-between py-3.5 text-sm"><span>{l}</span><Switch checked={prefs[k]} onChange={(v) => setPrefs({ ...prefs, [k]: v })} label={l} /></div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Security" icon={<KeyRound className="h-4 w-4" />} />
            <div className="p-5">
              <Button variant="outline" onClick={() => toast({ kind: "info", title: "Password change", description: "Available once production sign-in (SD-008) is built." })}>Change password</Button>
              <p className="label mt-6">Active sessions</p>
              <ul className="space-y-2">
                {[[Monitor, "Chrome · Windows", "Baramati · this device", true], [Smartphone, "Anekant app · Android", "Last active 2 days ago", false]].map(([I, d, w, cur], i) => {
                  const Icon = I as typeof Monitor;
                  return <li key={i} className="flex items-center gap-3 rounded-xl border p-3"><Icon className="h-5 w-5 text-subtle" /><div className="flex-1"><p className="text-sm font-medium">{d as string}</p><p className="text-xs text-muted">{w as string}</p></div>{cur ? <Badge tone="success">Current</Badge> : <Button size="sm" variant="ghost"><LogOut className="h-3.5 w-3.5" /> Revoke</Button>}</li>;
                })}
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
