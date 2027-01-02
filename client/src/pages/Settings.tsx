import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { User, Lock, Bell, Shield, LogOut, Save, Edit2, Loader2 } from "lucide-react";
import ProfilePhoto from "@/components/ProfilePhoto";
import { toast } from "sonner";
import { ConsentSettings } from "@/components/Consents";
import { AskForChange } from "@/components/EditRequests";
import { useLocation } from "wouter";

export default function Settings() {
  const { logout } = useAuth();
  const [, navigate] = useLocation();
  const [isEditing, setIsEditing] = useState(false);
  const profileQuery = trpc.member.getProfile.useQuery();
  const updateProfile = trpc.member.updateProfile.useMutation({
    onSuccess: () => {
      toast.success("Profile updated successfully!");
      setIsEditing(false);
      profileQuery.refetch();
    },
    onError: (err) => toast.error(err.message || "Could not update your profile."),
  });
  const profile = profileQuery.data;
  // Members ask the National Office to change what is on their record.
  const isMember = profile?.role === "user";
  const [profileData, setProfileData] = useState({
    fullName: "",
    email: "",
    phone: "",
    institution: "",
    degree: "",
    localCouncil: "",
    bio: "",
  });

  useEffect(() => {
    if (!profile) return;
    setProfileData({
      fullName: profile.name ?? "",
      email: profile.email ?? "",
      phone: profile.phone ?? "",
      institution: profile.institution ?? "",
      degree: profile.degree ?? "",
      localCouncil: profile.localCouncil ?? "",
      bio: profile.bio ?? "",
    });
  }, [profile]);

  // Notification channels the server stores (notification_preferences).
  const notificationPrefsQuery = trpc.myNotifications.preferences.useQuery();
  const [notifications, setNotifications] = useState({
    emailEnabled: true,
    inAppEnabled: true,
  });
  useEffect(() => {
    const p = notificationPrefsQuery.data;
    if (p) {
      setNotifications({
        emailEnabled: p.emailEnabled ?? true,
        inAppEnabled: p.inAppEnabled ?? true,
      });
    }
  }, [notificationPrefsQuery.data]);
  const saveNotifications = trpc.myNotifications.updatePreferences.useMutation({
    onSuccess: () => {
      toast.success("Notification preferences saved");
      void notificationPrefsQuery.refetch();
    },
    onError: (err) => toast.error(err.message || "Could not save your notification preferences."),
  });

  // Directory privacy, enforced by the server's directory listing.
  const privacyQuery = trpc.member.getPrivacy.useQuery();
  const [privacy, setPrivacy] = useState({ directoryVisible: true, showEmail: true });
  useEffect(() => {
    if (privacyQuery.data) setPrivacy(privacyQuery.data);
  }, [privacyQuery.data]);
  const savePrivacy = trpc.member.updatePrivacy.useMutation({
    onSuccess: (data) => {
      setPrivacy(data);
      toast.success("Privacy settings saved");
    },
    onError: (err) => toast.error(err.message || "Could not save your privacy settings."),
  });

  const changePassword = trpc.auth.changePassword.useMutation({
    onSuccess: () => {
      toast.success("Password changed. Other devices have been signed out.");
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
    },
    onError: (err) => toast.error(err.message || "Could not change your password."),
  });

  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const handleSaveProfile = () => {
    updateProfile.mutate(isMember ? { phone: profileData.phone, bio: profileData.bio } : {
      name: profileData.fullName,
      phone: profileData.phone,
      bio: profileData.bio,
      institution: profileData.institution,
      degree: profileData.degree,
      localCouncil: profileData.localCouncil,
    });
  };

  const handleChangePassword = () => {
    if (!passwords.currentPassword || !passwords.newPassword) {
      toast.error("Enter your current password and a new password.");
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast.error("The new passwords don't match.");
      return;
    }
    changePassword.mutate({
      currentPassword: passwords.currentPassword,
      newPassword: passwords.newPassword,
    });
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  if (profileQuery.isLoading) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center p-4">
        <Loader2 className="h-8 w-8 animate-spin text-[#138A73]" />
      </div>
    );
  }

  return (
    <div className="msap-page min-h-screen p-4 md:p-8">
      <div className="mx-auto max-w-4xl">
        {/* Header */}
        <div className="mb-8">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">
            Your account
          </p>
          <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#1B355E] sm:text-4xl">
            Settings
          </h1>
          <p className="mt-2 text-[#66788D]">Manage your account and preferences</p>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="profile" className="space-y-6">
          <TabsList className="max-w-full justify-start overflow-x-auto border border-[#D9E4E1] bg-[#E9F0EE]">
            <TabsTrigger value="profile" className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="notifications" className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Notifications
            </TabsTrigger>
            <TabsTrigger value="security" className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              Security
            </TabsTrigger>
            <TabsTrigger value="privacy" className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Privacy
            </TabsTrigger>
          </TabsList>

          {/* Profile Tab */}
          <TabsContent value="profile" className="space-y-6">
            <Card className="msap-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-[#1B355E]">Profile Information</CardTitle>
                  <CardDescription>{isMember ? "You can change your phone number and bio here." : "Update your personal details"}</CardDescription>
                </div>
                <Button
                  onClick={() => setIsEditing(!isEditing)}
                  variant="outline"
                  className="msap-btn-outline"
                >
                  <Edit2 className="mr-2 h-4 w-4" />
                  {isEditing ? "Cancel" : "Edit"}
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-5 pb-2">
                  <ProfilePhoto
                    photoUrl={profile?.profilePhotoUrl ?? ""}
                    initials={(profile?.name || "M").split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#1B355E]">Your photo</p>
                    <p className="text-sm text-[#66788D]">Shown on your profile and your membership card. Use a recent passport-style photo.</p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">
                      Full Name
                    </label>
                    <Input
                      value={profileData.fullName}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, fullName: e.target.value }))}
                      disabled={!isEditing || isMember}
                      className="disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">Email</label>
                    <Input
                      type="email"
                      value={profileData.email}
                      readOnly
                      disabled
                      className="disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">Phone</label>
                    <Input
                      value={profileData.phone}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, phone: e.target.value }))}
                      disabled={!isEditing}
                      className="disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">
                      Local Council
                    </label>
                    <Input
                      value={profileData.localCouncil}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, localCouncil: e.target.value }))}
                      disabled={!isEditing || isMember}
                      className="disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">
                      Institution
                    </label>
                    <Input
                      value={profileData.institution}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, institution: e.target.value }))}
                      disabled={!isEditing || isMember}
                      className="disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#1B355E]">Degree</label>
                    <Input
                      value={profileData.degree}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, degree: e.target.value }))}
                      disabled={!isEditing || isMember}
                      className="disabled:opacity-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#1B355E]">Bio</label>
                  <Textarea
                    value={profileData.bio}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, bio: e.target.value }))}
                    disabled={!isEditing}
                    className="min-h-24 disabled:opacity-50"
                  />
                </div>

                {isEditing && (
                  <Button
                    onClick={handleSaveProfile}
                    className="msap-primary-action w-full text-white"
                  >
                    <Save className="mr-2 h-4 w-4" />
                    Save Changes
                  </Button>
                )}
              </CardContent>
            </Card>
            {isMember && <AskForChange />}
          </TabsContent>

          {/* Notifications Tab */}
          <TabsContent value="notifications" className="space-y-6">
            <Card className="msap-card">
              <CardHeader>
                <CardTitle className="text-[#1B355E]">Notification Preferences</CardTitle>
                <CardDescription>Choose how you want to receive updates</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
                  <div>
                    <Label htmlFor="settings-email-notifications" className="font-semibold text-[#1B355E]">Email notifications</Label>
                    <p className="text-sm text-[#66788D]">Announcements, event invitations, voting reminders and opportunity alerts by email</p>
                  </div>
                  <Switch
                    id="settings-email-notifications"
                    checked={notifications.emailEnabled}
                    onCheckedChange={(checked) =>
                      setNotifications((prev) => ({ ...prev, emailEnabled: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
                  <div>
                    <Label htmlFor="settings-inapp-notifications" className="font-semibold text-[#1B355E]">In-portal notifications</Label>
                    <p className="text-sm text-[#66788D]">Show updates in the portal's notification bell</p>
                  </div>
                  <Switch
                    id="settings-inapp-notifications"
                    checked={notifications.inAppEnabled}
                    onCheckedChange={(checked) =>
                      setNotifications((prev) => ({ ...prev, inAppEnabled: checked }))
                    }
                  />
                </div>

                <Button
                  onClick={() => saveNotifications.mutate(notifications)}
                  disabled={saveNotifications.isPending}
                  className="msap-primary-action mt-4 w-full text-white"
                >
                  <Save className="mr-2 h-4 w-4" />
                  {saveNotifications.isPending ? "Saving…" : "Save preferences"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Security Tab */}
          <TabsContent value="security" className="space-y-6">
            <Card className="msap-card">
              <CardHeader>
                <CardTitle className="text-[#1B355E]">Change Password</CardTitle>
                <CardDescription>Update your password regularly for security</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label htmlFor="settings-currentPassword" className="mb-2 block text-sm font-semibold text-[#1B355E]">
                    Current Password
                  </label>
                  <Input
                    id="settings-currentPassword"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    value={passwords.currentPassword}
                    onChange={(e) => setPasswords((prev) => ({ ...prev, currentPassword: e.target.value }))}
                  />
                </div>

                <div>
                  <label htmlFor="settings-newPassword" className="mb-2 block text-sm font-semibold text-[#1B355E]">
                    New Password
                  </label>
                  <Input
                    id="settings-newPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    value={passwords.newPassword}
                    onChange={(e) => setPasswords((prev) => ({ ...prev, newPassword: e.target.value }))}
                  />
                </div>

                <div>
                  <label htmlFor="settings-confirmPassword" className="mb-2 block text-sm font-semibold text-[#1B355E]">
                    Confirm Password
                  </label>
                  <Input
                    id="settings-confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Confirm new password"
                    value={passwords.confirmPassword}
                    onChange={(e) => setPasswords((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                  />
                </div>

                <p className="text-xs text-[#66788D]">At least 8 characters, with a letter and a number.</p>
                <Button
                  onClick={handleChangePassword}
                  disabled={changePassword.isPending}
                  className="msap-primary-action w-full text-white"
                >
                  <Lock className="mr-2 h-4 w-4" />
                  {changePassword.isPending ? "Changing…" : "Change Password"}
                </Button>
              </CardContent>
            </Card>

            <Card className="border-red-200 bg-red-50">
              <CardHeader>
                <CardTitle className="text-red-700">Logout</CardTitle>
                <CardDescription>Sign out from your account</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  onClick={handleLogout}
                  variant="outline"
                  className="w-full border-red-300 text-red-700 hover:bg-red-100"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Logout
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Privacy Tab */}
          <TabsContent value="privacy" className="space-y-6">
            <Card className="msap-card">
              <CardHeader>
                <CardTitle className="text-[#1B355E]">Privacy Settings</CardTitle>
                <CardDescription>Control your privacy and visibility</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
                  <div>
                    <Label htmlFor="settings-directory-visible" className="font-semibold text-[#1B355E]">Show me in the member directory</Label>
                    <p className="text-sm text-[#66788D]">Other members can find your name, institution and local council</p>
                  </div>
                  <Switch
                    id="settings-directory-visible"
                    checked={privacy.directoryVisible}
                    onCheckedChange={(checked) => setPrivacy((prev) => ({ ...prev, directoryVisible: checked }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
                  <div>
                    <Label htmlFor="settings-show-email" className="font-semibold text-[#1B355E]">Show my email in the directory</Label>
                    <p className="text-sm text-[#66788D]">Hide it to keep your email visible only to officials</p>
                  </div>
                  <Switch
                    id="settings-show-email"
                    checked={privacy.showEmail}
                    disabled={!privacy.directoryVisible}
                    onCheckedChange={(checked) => setPrivacy((prev) => ({ ...prev, showEmail: checked }))}
                  />
                </div>

                <Button
                  onClick={() => savePrivacy.mutate(privacy)}
                  disabled={savePrivacy.isPending}
                  className="msap-primary-action mt-4 w-full text-white"
                >
                  <Save className="mr-2 h-4 w-4" />
                  {savePrivacy.isPending ? "Saving…" : "Save settings"}
                </Button>
              </CardContent>
            </Card>
            <ConsentSettings />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
