import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  User,
  Mail,
  CalendarDays,
  Sparkles,
  ShieldCheck,
  KeyRound,
  Bell,
  Download,
  Trash2,
  Globe,
  Clock,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteMyAccount,
  exportMyData,
  getMyProfile,
  updateMyProfile,
  updateNotificationPreferences,
} from "@/lib/profile.functions";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  validateProfileName,
  type NotificationPreferences,
} from "@/lib/profile-helpers";
import { getBrowserTimeZone, isValidTimeZone } from "@/lib/date-utils";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";
import { validatePasswordStrength } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { SettingsSkeleton } from "@/components/PageSkeletons";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings & Profile | FocusFlow AI" }] }),
  component: ProfilePage,
});

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function daysSince(iso: string | null) {
  if (!iso) return 0;
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((Date.now() - start) / 86_400_000));
}

function ProfilePage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const getFn = useServerFn(getMyProfile);
  const updateProfileFn = useServerFn(updateMyProfile);
  const updatePrefsFn = useServerFn(updateNotificationPreferences);
  const exportFn = useServerFn(exportMyData);
  const deleteAccountFn = useServerFn(deleteMyAccount);

  const me = useQuery({ queryKey: ["my-profile"], queryFn: () => getFn({}) });

  // Profile form state
  const [fullName, setFullName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Password form state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);

  // Notification preferences
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Export & deletion
  const [exporting, setExporting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    if (!me.data) return;
    setFullName(me.data.profile?.full_name?.trim() || "");
    const savedTz = me.data.profile?.timezone;
    const browserTz = getBrowserTimeZone();
    setTimezone(isValidTimeZone(savedTz) && savedTz !== "UTC" ? savedTz : browserTz);
    setPrefs(me.data.profile?.notification_preferences ?? DEFAULT_NOTIFICATION_PREFERENCES);
  }, [me.data]);

  if (me.error) {
    return (
      <div className="mx-auto max-w-3xl pb-24">
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive">Unable to load settings</CardTitle>
            <CardDescription>{me.error.message}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }
  if (me.isPending || !me.data) {
    return <SettingsSkeleton />;
  }

  const displayName = me.data.profile?.full_name?.trim() || "Not set yet";
  const email = me.data.email || "Email unavailable";
  const memberSince = me.data.memberSince ?? null;
  const lastSignInAt = me.data.lastSignInAt ?? null;
  const provider = me.data.provider ?? "email";
  const days = daysSince(memberSince);
  const memberSinceLabel = memberSince ? formatDate(memberSince) : "Just now";
  const lastSignInLabel = lastSignInAt ? formatDateTime(lastSignInAt) : "Current session";
  const daysLabel = memberSince ? `${days} ${pluralize(days, "Day")}` : "Less than a day";

  const detectedTz = getBrowserTimeZone();
  const timezoneOptions = Array.from(new Set([timezone, detectedTz, ...COMMON_TIMEZONES])).filter(
    isValidTimeZone,
  );

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (savingProfile) return;
    const check = validateProfileName(fullName);
    if (!check.valid) {
      setNameError(check.error ?? "Display name is required.");
      nameInputRef.current?.focus();
      return;
    }
    setNameError(null);
    setSavingProfile(true);
    try {
      await updateProfileFn({ data: { fullName: check.value, timezone } });
      await qc.invalidateQueries({ queryKey: ["my-profile"] });
      toast.success("Profile updated.");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (savingPassword) return;
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      setPasswordError(strengthErr);
      passwordInputRef.current?.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      confirmPasswordRef.current?.focus();
      return;
    }
    setPasswordError(null);
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated successfully.");
    } catch (err: any) {
      const message = err?.message ?? "Could not update password.";
      setPasswordError(message);
      toast.error(message);
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleTogglePreference(key: keyof NotificationPreferences, checked: boolean) {
    if (savingPrefs) return;
    const nextPrefs = { ...prefs, [key]: checked };
    const previous = prefs;
    setPrefs(nextPrefs);
    setSavingPrefs(true);
    try {
      await updatePrefsFn({ data: nextPrefs });
      await qc.invalidateQueries({ queryKey: ["my-profile"] });
      toast.success("Notification preferences saved.");
    } catch (err: any) {
      setPrefs(previous);
      toast.error(err?.message ?? "Failed to save notification preferences.");
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleExportData() {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = await exportFn({});
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `focusflow-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Personal data export downloaded.");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to export personal data.");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount() {
    if (deletingAccount || deleteConfirmText !== "DELETE") return;
    setDeletingAccount(true);
    try {
      await deleteAccountFn({ data: { confirmation: "DELETE" } });
      await supabase.auth.signOut();
      qc.clear();
      toast.success("Your account and data have been permanently deleted.");
      setDeleteDialogOpen(false);
      await navigate({ to: "/auth" });
    } catch (err: any) {
      toast.error(err?.message ?? "Could not delete account.");
    } finally {
      setDeletingAccount(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      <header>
        <p className="text-xs uppercase tracking-widest text-primary">Account</p>
        <h1 className="font-display text-3xl font-semibold">Settings & Profile</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, timezone, security, notifications, and personal data.
        </p>
      </header>

      {/* 1. Profile Edit */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-4 w-4 text-primary" /> Edit profile
          </CardTitle>
          <CardDescription>
            Used in your AI Coach greetings and daily timezone calculations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="profile-full-name">Display name</Label>
              <Input
                ref={nameInputRef}
                id="profile-full-name"
                name="fullName"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="Your name"
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? "profile-name-error" : undefined}
              />
              {nameError && (
                <p id="profile-name-error" className="text-xs text-destructive" role="alert">
                  {nameError}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-timezone" className="flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-muted-foreground" /> Preferred timezone
              </Label>
              <select
                id="profile-timezone"
                name="timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz === detectedTz ? `${tz} (Device detected)` : tz}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {savingProfile ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 2. Account Overview */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> Account & security summary
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border/60">
          <Row icon={User} label="Display Name" value={displayName} />
          <Row icon={Mail} label="Email" value={email} mono />
          <Row icon={ShieldCheck} label="Authentication Provider" value={provider.toUpperCase()} />
          <Row icon={CalendarDays} label="Member Since" value={memberSinceLabel} />
          <Row icon={Clock} label="Last Sign-In" value={lastSignInLabel} />
          <Row icon={Sparkles} label="Using FocusFlow AI For" value={daysLabel} />
        </CardContent>
      </Card>

      {/* 3. Notification Preferences */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Notification preferences
          </CardTitle>
          <CardDescription>
            Choose which productivity nudges and milestone alerts you receive in FocusFlow.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/60">
          <PreferenceRow
            id="pref-daily-reminder"
            title="Daily tracking reminders"
            description="Nudge to log activities before the end of your local day."
            checked={prefs.dailyReminder}
            disabled={savingPrefs}
            onCheckedChange={(checked) => handleTogglePreference("dailyReminder", checked)}
          />
          <PreferenceRow
            id="pref-weekly-report"
            title="Weekly performance summary"
            description="Receive FocusFlow Score recaps when new weekly reports are ready."
            checked={prefs.weeklyReport}
            disabled={savingPrefs}
            onCheckedChange={(checked) => handleTogglePreference("weeklyReport", checked)}
          />
          <PreferenceRow
            id="pref-streak-alerts"
            title="Habit streak protection"
            description="Alerts when a scheduled habit check-in is due today."
            checked={prefs.streakAlerts}
            disabled={savingPrefs}
            onCheckedChange={(checked) => handleTogglePreference("streakAlerts", checked)}
          />
          <PreferenceRow
            id="pref-milestone-celebrations"
            title="Milestone celebrations"
            description="Show visual celebrations for 7-day, 14-day, and 30-day streaks and goals."
            checked={prefs.milestoneCelebrations}
            disabled={savingPrefs}
            onCheckedChange={(checked) => handleTogglePreference("milestoneCelebrations", checked)}
          />
        </CardContent>
      </Card>

      {/* 4. Security / Change Password */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" /> Security & password
          </CardTitle>
          <CardDescription>
            Use at least 8 characters with uppercase, lowercase, numbers, and symbols.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  ref={passwordInputRef}
                  id="new-password"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? "password-change-error" : undefined}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-new-password">Confirm new password</Label>
                <Input
                  ref={confirmPasswordRef}
                  id="confirm-new-password"
                  name="confirmNewPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? "password-change-error" : undefined}
                />
              </div>
            </div>
            {passwordError && (
              <p id="password-change-error" className="text-xs text-destructive" role="alert">
                {passwordError}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" disabled={savingPassword}>
                {savingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {savingPassword ? "Updating…" : "Update password"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 5. Personal Data Export & Account Deletion */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-4 w-4 text-primary" /> Your data & account ownership
          </CardTitle>
          <CardDescription>
            Download a portable JSON archive of your activities, goals, habits, tasks, decrypted
            emotional reflections, and Life Stories—or permanently remove your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Export personal data</p>
            <p className="text-xs text-muted-foreground">
              Includes all records protected by your Row Level Security policy.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={handleExportData} disabled={exporting}>
            {exporting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            {exporting ? "Preparing JSON…" : "Download JSON export"}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-4 w-4" /> Danger zone
          </CardTitle>
          <CardDescription>
            Permanently deleting your account removes your login credentials and cascades deletion
            of all tracked activities, habits, tasks, emotions, goals, and AI reports. This cannot
            be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-end">
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setDeleteConfirmText("");
              setDeleteDialogOpen(true);
            }}
          >
            <Trash2 className="mr-2 h-4 w-4" /> Delete account
          </Button>
        </CardContent>
      </Card>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => !deletingAccount && setDeleteDialogOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive">Permanently delete account?</DialogTitle>
            <DialogDescription>
              This action is irreversible. Your profile, activity logs, goals, habits, tasks,
              emotional reflections, and generated reports will be permanently erased. Consider
              downloading your JSON export first.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="delete-account-confirm">
              Type <span className="font-mono font-semibold text-foreground">DELETE</span> to
              confirm
            </Label>
            <Input
              id="delete-account-confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              disabled={deletingAccount}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deletingAccount}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={deletingAccount || deleteConfirmText !== "DELETE"}
            >
              {deletingAccount && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {deletingAccount ? "Deleting…" : "Permanently delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: any;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface/60 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
        <p
          className={`mt-1 text-base text-foreground ${mono ? "font-mono break-all" : "font-medium"}`}
        >
          {value}
        </p>
      </div>
    </div>
  );
}

function PreferenceRow({
  id,
  title,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="cursor-pointer text-sm font-medium text-foreground">
          {title}
        </Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  );
}
