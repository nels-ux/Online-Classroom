"use client";

import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";

type Profile = {
  id: string;
  full_name: string;
  role: "teacher" | "student";
  section: string | null;
};

type Submission = {
  id: string;
  activity_id: string;
  student_id: string;
  content: string | null;
  attachment_url: string | null;
  submitted_at: string;
  score: number | null;
  feedback: string | null;
  profiles?: { full_name: string; section: string | null } | null;
};

type Activity = {
  id: string;
  teacher_id: string;
  title: string;
  subject: string;
  instructions: string;
  due_at: string | null;
  attachment_url: string | null;
  published: boolean;
  allow_resubmissions: boolean;
  created_at: string;
  submissions: Submission[];
};

type View = "overview" | "activities" | "submissions";
type ActivityForm = {
  title: string;
  subject: string;
  instructions: string;
  dueAt: string;
  externalLink: string;
  allowResubmissions: boolean;
};

const emptyActivityForm: ActivityForm = {
  title: "",
  subject: "",
  instructions: "",
  dueAt: "",
  externalLink: "",
  allowResubmissions: false,
};

const supabase = getSupabase();

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "G";
}

function formatDate(value: string | null, withTime = false) {
  if (!value) return "No due date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No due date";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

function dueLabel(value: string | null) {
  if (!value) return "No deadline";
  const remaining = new Date(value).getTime() - Date.now();
  if (remaining < 0) return "Past due";
  const days = Math.ceil(remaining / 86_400_000);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

function statusFor(submission?: Submission) {
  if (!submission) return "Not submitted";
  return submission.score === null ? "Submitted" : "Graded";
}

function ErrorMessage({ children }: { children: ReactNode }) {
  return <div className="notice notice-error" role="alert">{children}</div>;
}

function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className={`modal-card${wide ? " modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (user: User) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim(), section: section.trim() || null } },
        });
        if (signUpError) throw signUpError;
        if (data.session && data.user) await onAuthenticated(data.user);
        else setMessage("Check your inbox to confirm your email, then sign in.");
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) throw signInError;
        if (data.user) await onAuthenticated(data.user);
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-art">
        <div className="auth-brand"><span className="brand-mark"><Sparkles size={18} /></span> gather<span className="brand-period">.</span></div>
        <div className="art-copy">
          <div className="eyebrow light-eyebrow"><span /> YOUR CLASSROOM, IN GOOD COMPANY</div>
          <h1>Good things<br />happen when<br /><em>we learn together.</em></h1>
          <p>A little more space for curious minds, thoughtful work, and the people who make it matter.</p>
        </div>
        <div className="art-note">
          <div className="note-avatars"><span>J</span><span>M</span><span>A</span><span>+8</span></div>
          <div><strong>Your class, all in one place</strong><small>Activities, ideas &amp; progress</small></div>
          <ArrowUpRight size={19} />
        </div>
        <div className="art-decoration decoration-one" />
        <div className="art-decoration decoration-two" />
      </section>
      <section className="auth-panel">
        <div className="auth-mobile-brand"><span className="brand-mark"><Sparkles size={17} /></span> gather<span className="brand-period">.</span></div>
        <div className="auth-form-wrap">
          <div className="auth-welcome">
            <span className="welcome-icon"><GraduationCap size={22} /></span>
            <div className="eyebrow">WELCOME TO GATHER</div>
            <h2>{mode === "login" ? "Pick up where you left off." : "Let’s get your class started."}</h2>
            <p>{mode === "login" ? "Sign in to your classroom." : "Create your student account in a moment."}</p>
          </div>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {message && <div className="notice notice-success">{message}</div>}
          <form onSubmit={submit} className="auth-form">
            {mode === "signup" && (
              <>
                <label className="field-label">Your name
                  <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Jamie Parker" required autoComplete="name" />
                </label>
                <label className="field-label">Class or section <span className="optional">Optional</span>
                  <input value={section} onChange={(event) => setSection(event.target.value)} placeholder="e.g. Room 204" />
                </label>
              </>
            )}
            <label className="field-label">Email address
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@school.edu" required autoComplete="email" />
            </label>
            <label className="field-label">Password
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" required minLength={6} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            </label>
            <button type="submit" className="button button-primary button-full" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : null}
              {mode === "login" ? "Sign in to your classroom" : "Create student account"}
              {!busy && <ArrowUpRight size={17} />}
            </button>
          </form>
          <p className="auth-switch">
            {mode === "login" ? "New around here?" : "Already have an account?"}{" "}
            <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setMessage(""); }}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <div className="auth-foot"><span><CheckCircle2 size={14} /> A safe space to learn</span><span>Teachers: ask your school admin for access</span></div>
        </div>
      </section>
    </main>
  );
}

export function ClassroomApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("overview");
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadActivities = useCallback(async (currentProfile: Profile): Promise<Activity[]> => {
    if (!supabase) return [];
    const query = currentProfile.role === "teacher"
      ? supabase.from("activities").select("*, submissions(id, activity_id, student_id, content, attachment_url, submitted_at, score, feedback, profiles(full_name, section))").order("created_at", { ascending: false })
      : supabase.from("activities").select("*, submissions(id, activity_id, student_id, content, attachment_url, submitted_at, score, feedback)").eq("published", true).order("due_at", { ascending: true, nullsFirst: false });
    const { data, error: queryError } = await query;
    if (queryError) throw queryError;
    const loadedActivities = data ?? [];
    setActivities(loadedActivities);
    return loadedActivities;
  }, []);

  const loadProfile = useCallback(async (user: User) => {
    if (!supabase) return;
    const { data, error: profileError } = await supabase.from("profiles").select("id, full_name, role, section").eq("id", user.id).single();
    if (profileError) throw profileError;
    const nextProfile = data as Profile;
    setProfile(nextProfile);
    await loadActivities(nextProfile);
  }, [loadActivities]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    const syncSession = async (nextSession: Session | null) => {
      if (!active) return;
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setActivities([]);
        setLoading(false);
        return;
      }
      try {
        setError("");
        await loadProfile(nextSession.user);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load your classroom.");
      } finally {
        if (active) setLoading(false);
      }
    };
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void syncSession(nextSession);
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) throw sessionError;
      return syncSession(data.session);
    }).catch((sessionError: unknown) => {
      if (active) {
        setError(sessionError instanceof Error ? sessionError.message : "Could not restore your session.");
        setLoading(false);
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const onAuthenticated = useCallback(async (user: User) => {
    setLoading(true);
    setError("");
    try {
      await loadProfile(user);
      setSession({ user } as Session);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Your profile is still being set up. Try signing in again.");
      throw loadError;
    } finally {
      setLoading(false);
    }
  }, [loadProfile]);

  const refresh = useCallback(async () => {
    if (!profile) return;
    try {
      const loadedActivities = await loadActivities(profile);
      setSelectedActivity((selected) => selected
        ? loadedActivities.find((activity) => activity.id === selected.id) ?? selected
        : null);
      setError("");
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Could not refresh activities.");
    }
  }, [loadActivities, profile]);

  async function signOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  if (!supabase) return <SetupScreen />;
  if (loading) return <LoadingScreen />;
  if (!session || !profile) {
    return <>
      {error && <div className="auth-error-banner"><ErrorMessage>{error}</ErrorMessage></div>}
      <AuthScreen onAuthenticated={onAuthenticated} />
    </>;
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar${mobileMenuOpen ? " sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><Sparkles size={17} /></span><span>gather<span className="brand-period">.</span></span>
          <button className="mobile-close icon-button" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation"><X size={19} /></button>
        </div>
        <div className="workspace-switcher">
          <span className="workspace-icon"><BookOpen size={17} /></span>
          <span><strong>My classroom</strong><small>{profile.role === "teacher" ? "Teacher workspace" : profile.section || "Student space"}</small></span>
          <ChevronDown size={15} className="workspace-chevron" />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <NavButton active={view === "overview"} onClick={() => { setView("overview"); setMobileMenuOpen(false); }} icon={<LayoutDashboard size={18} />}>Overview</NavButton>
          <NavButton active={view === "activities"} onClick={() => { setView("activities"); setMobileMenuOpen(false); }} icon={<BookOpen size={18} />}>Activities <span className="nav-count">{activities.length}</span></NavButton>
          {profile.role === "teacher" && <NavButton active={view === "submissions"} onClick={() => { setView("submissions"); setMobileMenuOpen(false); }} icon={<Users size={18} />}>Student work</NavButton>}
        </nav>
        {profile.role === "teacher" && (
          <div className="sidebar-tip">
            <span className="tip-spark"><Sparkles size={15} /></span>
            <strong>A little classroom magic</strong>
            <p>Thoughtful activities make room for big ideas.</p>
            <button onClick={() => { setEditingActivity(null); setShowActivityForm(true); }}>Create an activity <ArrowUpRight size={14} /></button>
          </div>
        )}
        <div className="sidebar-bottom">
          <button className="help-link" onClick={() => window.open("https://supabase.com/docs", "_blank", "noopener,noreferrer")}><CircleHelp size={17} /> Help &amp; support</button>
          <div className="profile-menu">
            <span className="avatar">{initials(profile.full_name || session.user.email || "")}</span>
            <span className="profile-info"><strong>{profile.full_name || "Classroom member"}</strong><small>{profile.role === "teacher" ? "Teacher" : "Student"}</small></span>
            <button className="icon-button signout-button" onClick={signOut} aria-label="Sign out"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      {mobileMenuOpen && <button className="sidebar-scrim" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}
      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open navigation"><Menu size={21} /></button>
          <div className="breadcrumb"><span>Classroom</span><span className="breadcrumb-slash">/</span><strong>{view === "overview" ? "Overview" : view === "activities" ? "Activities" : "Student work"}</strong></div>
          <div className="topbar-right">
            <span className={`role-pill ${profile.role}`}>{profile.role === "teacher" ? "Teacher view" : "Student view"}</span>
            <span className="topbar-avatar avatar">{initials(profile.full_name || "")}</span>
          </div>
        </header>
        <div className="page-content">
          {error && <div className="inline-error"><ErrorMessage>{error}</ErrorMessage><button className="icon-button" onClick={() => setError("")} aria-label="Dismiss error"><X size={16} /></button></div>}
          {profile.role === "teacher"
            ? <TeacherDashboard
              profile={profile}
              activities={activities}
              view={view}
              onView={setView}
              onCreate={() => { setEditingActivity(null); setShowActivityForm(true); }}
              onEdit={(activity) => { setEditingActivity(activity); setShowActivityForm(true); }}
              onDelete={async (activity) => {
                if (!supabase || !window.confirm(`Delete “${activity.title}” and its submissions? This cannot be undone.`)) return;
                const { error: deleteError } = await supabase.from("activities").delete().eq("id", activity.id);
                if (deleteError) setError(deleteError.message);
                else await refresh();
              }}
              onInspect={setSelectedActivity}
            />
            : <StudentDashboard profile={profile} activities={activities} view={view} onView={setView} onOpen={setSelectedActivity} />}
        </div>
      </main>
      {showActivityForm && profile.role === "teacher" && (
        <ActivityEditor
          userId={session.user.id}
          activity={editingActivity}
          onClose={() => setShowActivityForm(false)}
          onSaved={async () => { setShowActivityForm(false); await refresh(); }}
          onError={setError}
        />
      )}
      {selectedActivity && profile.role === "teacher" && (
        <TeacherReview activity={selectedActivity} onClose={() => setSelectedActivity(null)} onUpdated={refresh} onError={setError} />
      )}
      {selectedActivity && profile.role === "student" && (
        <StudentActivity activity={selectedActivity} userId={session.user.id} onClose={() => setSelectedActivity(null)} onSubmitted={async () => { setSelectedActivity(null); await refresh(); }} onError={setError} />
      )}
    </div>
  );
}

function NavButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return <button className={`nav-item${active ? " active" : ""}`} onClick={onClick}>{icon}<span>{children}</span></button>;
}

function TeacherDashboard({
  profile,
  activities,
  view,
  onView,
  onCreate,
  onEdit,
  onDelete,
  onInspect,
}: {
  profile: Profile;
  activities: Activity[];
  view: View;
  onView: (view: View) => void;
  onCreate: () => void;
  onEdit: (activity: Activity) => void;
  onDelete: (activity: Activity) => void;
  onInspect: (activity: Activity) => void;
}) {
  const totalSubmissions = activities.reduce((total, activity) => total + activity.submissions.length, 0);
  const needsGrading = activities.reduce((total, activity) => total + activity.submissions.filter((submission) => submission.score === null).length, 0);
  const greetingName = profile.full_name.split(" ")[0] || "there";

  return (
    <>
      <section className="welcome-banner teacher-banner">
        <div className="welcome-banner-copy">
          <span className="eyebrow"><span className="live-dot" /> YOUR TEACHER WORKSPACE</span>
          <h1>Good morning, {greetingName}<span className="wave">✳</span></h1>
          <p>Your classroom is ready for another day of good questions.</p>
          <button className="button button-primary" onClick={onCreate}><Plus size={17} /> Create an activity</button>
        </div>
        <div className="banner-art" aria-hidden="true">
          <div className="banner-sun" />
          <div className="banner-paper paper-back"><span /><span /><span /></div>
          <div className="banner-paper paper-front"><i /><i /><i /><i /></div>
          <div className="banner-pencil" />
          <div className="banner-star star-a">✳</div><div className="banner-star star-b">✦</div>
        </div>
      </section>
      <section className="stats-grid" aria-label="Classroom summary">
        <StatCard label="Activities shared" value={activities.length} detail="Ready for your class" icon={<BookOpen size={18} />} tone="lavender" />
        <StatCard label="Student submissions" value={totalSubmissions} detail="Across all activities" icon={<Users size={18} />} tone="peach" />
        <StatCard label="Waiting for you" value={needsGrading} detail={needsGrading === 1 ? "One to take a look at" : "Ready for feedback"} icon={<FileText size={18} />} tone="mint" />
      </section>
      {view === "submissions" ? (
        <TeacherSubmissionList activities={activities} onInspect={onInspect} />
      ) : (
        <section className="section-block">
          <div className="section-heading">
            <div><span className="eyebrow">YOUR CLASSROOM</span><h2>{view === "overview" ? "A look at your activities" : "All activities"}</h2></div>
            {activities.length > 0 && <button className="text-button" onClick={() => onView(view === "overview" ? "activities" : "overview")}>{view === "overview" ? "See all activities" : "Back to overview"} <ArrowUpRight size={15} /></button>}
          </div>
          {activities.length === 0
            ? <EmptyState icon={<BookOpen size={23} />} title="Your first activity starts here" detail="Share an assignment, a reading, or a question worth thinking about." action="Create an activity" onClick={onCreate} />
            : <div className="activity-grid">{activities.slice(0, view === "overview" ? 3 : undefined).map((activity, index) => (
              <TeacherActivityCard key={activity.id} activity={activity} index={index} onEdit={() => onEdit(activity)} onDelete={() => onDelete(activity)} onInspect={() => onInspect(activity)} />
            ))}</div>}
        </section>
      )}
    </>
  );
}

function StatCard({ label, value, detail, icon, tone }: { label: string; value: number; detail: string; icon: ReactNode; tone: string }) {
  return <article className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-detail">{detail}</div><span className="stat-arrow"><ArrowUpRight size={16} /></span></article>;
}

function TeacherActivityCard({
  activity,
  index,
  onEdit,
  onDelete,
  onInspect,
}: {
  activity: Activity;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  onInspect: () => void;
}) {
  const ungraded = activity.submissions.filter((submission) => submission.score === null).length;
  const palette = ["card-lavender", "card-peach", "card-mint", "card-yellow"];
  return (
    <article className={`activity-card ${palette[index % palette.length]}`}>
      <div className="activity-card-top"><span className="subject-pill">{activity.subject}</span><div className="card-actions">
        <button className="icon-button" onClick={onEdit} aria-label={`Edit ${activity.title}`} title="Edit activity"><FileText size={16} /></button>
        <button className="icon-button" onClick={onDelete} aria-label={`Delete ${activity.title}`} title="Delete activity"><X size={16} /></button>
      </div></div>
      <button className="activity-card-main" onClick={onInspect}>
        <h3>{activity.title}</h3>
        <p>{activity.instructions}</p>
      </button>
      <div className="activity-card-meta">
        <span><Clock3 size={14} />{activity.due_at ? formatDate(activity.due_at) : "No due date"}</span>
        <button onClick={onInspect} className={`submission-count${ungraded ? " needs-review" : ""}`}>
          <Users size={14} />{activity.submissions.length} {activity.submissions.length === 1 ? "submission" : "submissions"}{ungraded > 0 && <i>{ungraded} new</i>}
        </button>
      </div>
    </article>
  );
}

function TeacherSubmissionList({ activities, onInspect }: { activities: Activity[]; onInspect: (activity: Activity) => void }) {
  const submittedActivities = activities.filter((activity) => activity.submissions.length);
  return (
    <section className="section-block">
      <div className="section-heading"><div><span className="eyebrow">STUDENT WORK</span><h2>Submissions to review</h2></div></div>
      {submittedActivities.length === 0
        ? <EmptyState icon={<Users size={23} />} title="Student work will show up here" detail="Once students submit their work, you can review and leave feedback here." />
        : <div className="submission-table">
          <div className="submission-table-head"><span>ACTIVITY</span><span>SUBMITTED</span><span>TO REVIEW</span><span /></div>
          {submittedActivities.flatMap((activity) => activity.submissions.map((submission) => (
            <button className="submission-row" key={submission.id} onClick={() => onInspect(activity)}>
              <span className="submission-student"><span className="avatar avatar-small">{initials(submission.profiles?.full_name || "Student")}</span><span><strong>{submission.profiles?.full_name || "Student"}</strong><small>{activity.title}</small></span></span>
              <span className="submission-date">{formatDate(submission.submitted_at)}</span>
              <span className={`status-badge ${submission.score === null ? "status-pending" : "status-graded"}`}>{submission.score === null ? "Needs review" : "Graded"}</span>
              <ArrowUpRight size={16} className="row-arrow" />
            </button>
          )))}
        </div>}
    </section>
  );
}

function StudentDashboard({
  profile,
  activities,
  view,
  onView,
  onOpen,
}: {
  profile: Profile;
  activities: Activity[];
  view: View;
  onView: (view: View) => void;
  onOpen: (activity: Activity) => void;
}) {
  const openCount = activities.filter((activity) => !activity.submissions[0]).length;
  const gradedCount = activities.filter((activity) => activity.submissions[0]?.score !== null && activity.submissions[0]).length;
  const greetingName = profile.full_name.split(" ")[0] || "there";
  return (
    <>
      <section className="welcome-banner student-banner">
        <div className="welcome-banner-copy">
          <span className="eyebrow"><span className="live-dot" /> YOUR STUDENT SPACE</span>
          <h1>Hey, {greetingName}<span className="wave">✳</span></h1>
          <p>Every good question is the beginning of something.</p>
          <button className="button button-primary" onClick={() => onView("activities")}><BookOpen size={17} /> Explore activities</button>
        </div>
        <div className="banner-art student-art" aria-hidden="true">
          <div className="banner-sun" />
          <div className="student-book book-one" /><div className="student-book book-two" /><div className="student-book book-three" />
          <div className="banner-star star-a">✳</div><div className="banner-star star-b">✦</div>
        </div>
      </section>
      <section className="stats-grid student-stats">
        <StatCard label="Ready when you are" value={openCount} detail="Activities to get started" icon={<BookOpen size={18} />} tone="lavender" />
        <StatCard label="Sent in" value={activities.length - openCount} detail="Your work, safely saved" icon={<Send size={18} />} tone="peach" />
        <StatCard label="Feedback received" value={gradedCount} detail="A little progress adds up" icon={<CheckCircle2 size={18} />} tone="mint" />
      </section>
      <section className="section-block">
        <div className="section-heading"><div><span className="eyebrow">{view === "overview" ? "YOUR LEARNING" : "CLASS ACTIVITIES"}</span><h2>{view === "overview" ? "What’s on your desk" : "All activities"}</h2></div>
          {view === "overview" && activities.length > 3 && <button className="text-button" onClick={() => onView("activities")}>See all activities <ArrowUpRight size={15} /></button>}
        </div>
        {activities.length === 0
          ? <EmptyState icon={<Sparkles size={23} />} title="A little quiet in here" detail="Your teacher’s activities will show up here when they’re ready." />
          : <div className="activity-grid">{activities.slice(0, view === "overview" ? 3 : undefined).map((activity, index) => (
            <StudentActivityCard key={activity.id} activity={activity} index={index} onClick={() => onOpen(activity)} />
          ))}</div>}
      </section>
    </>
  );
}

function StudentActivityCard({ activity, index, onClick }: { activity: Activity; index: number; onClick: () => void }) {
  const submission = activity.submissions[0];
  const status = statusFor(submission);
  const palette = ["card-lavender", "card-peach", "card-mint", "card-yellow"];
  return (
    <article className={`activity-card student-activity-card ${palette[index % palette.length]}`}>
      <div className="activity-card-top"><span className="subject-pill">{activity.subject}</span><span className={`status-badge ${status === "Graded" ? "status-graded" : status === "Submitted" ? "status-submitted" : "status-pending"}`}>{status}</span></div>
      <button className="activity-card-main" onClick={onClick}>
        <h3>{activity.title}</h3>
        <p>{activity.instructions}</p>
      </button>
      <div className="student-card-footer">
        <span className="due-chip"><Clock3 size={14} />{dueLabel(activity.due_at)}</span>
        {submission?.score !== null && submission && <span className="grade-chip">{submission.score} pts</span>}
        <button className="open-activity" onClick={onClick}>{submission ? "View work" : "Open activity"} <ArrowUpRight size={15} /></button>
      </div>
    </article>
  );
}

function EmptyState({ icon, title, detail, action, onClick }: { icon: ReactNode; title: string; detail: string; action?: string; onClick?: () => void }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><h3>{title}</h3><p>{detail}</p>{action && onClick && <button className="button button-secondary" onClick={onClick}><Plus size={16} />{action}</button>}</div>;
}

function ActivityEditor({
  userId,
  activity,
  onClose,
  onSaved,
  onError,
}: {
  userId: string;
  activity: Activity | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState<ActivityForm>(() => ({
    ...emptyActivityForm,
    title: activity?.title ?? "",
    subject: activity?.subject ?? "",
    instructions: activity?.instructions ?? "",
    dueAt: activity?.due_at ? new Date(new Date(activity.due_at).getTime() - new Date(activity.due_at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "",
    externalLink: activity?.attachment_url?.startsWith("http") ? activity.attachment_url : "",
    allowResubmissions: activity?.allow_resubmissions ?? false,
  }));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setFormError("");
    onError("");
    try {
      const id = activity?.id ?? crypto.randomUUID();
      if (file && file.size > 10 * 1024 * 1024) throw new Error("Please choose a file smaller than 10 MB.");
      const values = {
        title: form.title.trim(),
        subject: form.subject.trim(),
        instructions: form.instructions.trim(),
        due_at: form.dueAt ? new Date(form.dueAt).toISOString() : null,
        attachment_url: form.externalLink.trim() || activity?.attachment_url || null,
        allow_resubmissions: form.allowResubmissions,
      };
      if (!activity) {
        const { error: insertError } = await supabase.from("activities").insert({ id, teacher_id: userId, ...values, published: true });
        if (insertError) throw insertError;
      }
      if (file) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const path = `${userId}/${id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("activity-attachments").upload(path, file, { upsert: false });
        if (uploadError) {
          if (!activity) await supabase.from("activities").delete().eq("id", id);
          throw uploadError;
        }
        values.attachment_url = path;
      }
      if (activity) {
        const { error: updateError } = await supabase.from("activities").update(values).eq("id", id);
        if (updateError) throw updateError;
      } else if (file || form.externalLink.trim()) {
        const { error: updateError } = await supabase.from("activities").update({ attachment_url: values.attachment_url }).eq("id", id);
        if (updateError) throw updateError;
      }
      await onSaved();
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : "Could not save this activity.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={activity ? "Edit activity" : "Create an activity"} onClose={onClose} wide>
    <form className="editor-form" onSubmit={save}>
      <div className="editor-intro"><span className="welcome-icon"><Sparkles size={19} /></span><p>{activity ? "Make a few changes and keep your class in the loop." : "Give your class something interesting to explore."}</p></div>
      {formError && <ErrorMessage>{formError}</ErrorMessage>}
      <div className="form-two-col">
        <label className="field-label">Activity title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. The stories our city tells" required maxLength={160} /></label>
        <label className="field-label">Subject or topic<input value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="e.g. Social studies" required maxLength={80} /></label>
      </div>
      <label className="field-label">Instructions<textarea value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} placeholder="What should students know or do? Add all the details they need." required rows={5} /></label>
      <label className="field-label">Due date and time <span className="optional">Optional</span><input type="datetime-local" value={form.dueAt} onChange={(event) => setForm({ ...form, dueAt: event.target.value })} /></label>
      <div className="field-label">Add a resource <span className="optional">Optional</span>
        <div className="attachment-picker"><label className="file-pick"><Paperclip size={17} /><span>{file?.name || "Choose a PDF, document, or image"}</span><input type="file" accept=".pdf,.doc,.docx,.pptx,.xlsx,image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label><small>Up to 10 MB</small></div>
        {activity?.attachment_url && !file && <div className="current-file"><Check size={14} /> Existing resource attached</div>}
      </div>
      <label className="field-label">Or add an external link<input type="url" value={form.externalLink} onChange={(event) => setForm({ ...form, externalLink: event.target.value })} placeholder="https://" /></label>
      <label className="toggle-row"><input type="checkbox" checked={form.allowResubmissions} onChange={(event) => setForm({ ...form, allowResubmissions: event.target.checked })} /><span><strong>Allow resubmissions</strong><small>Students can update their work until it has been graded.</small></span></label>
      <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{activity ? "Save changes" : "Share activity"}</button></div>
    </form>
  </Modal>;
}

function TeacherReview({
  activity,
  onClose,
  onUpdated,
  onError,
}: {
  activity: Activity;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const submissions = activity.submissions;

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    async function signLinks() {
      const resolved: Record<string, string> = {};
      for (const submission of submissions) {
        const path = submission.attachment_url;
        if (path && !path.startsWith("http")) {
          const { data, error: linkError } = await supabase!.storage.from("student-submissions").createSignedUrl(path, 3600);
          if (linkError) onError(linkError.message);
          else if (data) resolved[submission.id] = data.signedUrl;
        } else if (path) resolved[submission.id] = path;
      }
      if (!cancelled) setLinks(resolved);
    }
    void signLinks();
    return () => { cancelled = true; };
  }, [onError, submissions]);

  async function grade(event: FormEvent<HTMLFormElement>, submission: Submission) {
    event.preventDefault();
    if (!supabase) return;
    const data = new FormData(event.currentTarget);
    const score = data.get("score");
    const feedback = String(data.get("feedback") ?? "").trim();
    if (score === null || score === "" || Number(score) < 0) {
      onError("Enter a score of zero or more.");
      return;
    }
    setBusyId(submission.id);
    const { error: gradeError } = await supabase.from("submissions").update({ score: Number(score), feedback }).eq("id", submission.id);
    if (gradeError) onError(gradeError.message);
    else await onUpdated();
    setBusyId("");
  }

  return <Modal title="Student work" onClose={onClose} wide>
    <div className="review-context"><span className="subject-pill">{activity.subject}</span><h3>{activity.title}</h3><p>{activity.instructions}</p></div>
    {submissions.length === 0 ? <EmptyState icon={<Users size={21} />} title="No submissions yet" detail="Student work will appear here as soon as it comes in." /> : (
      <div className="review-list">{submissions.map((submission) => (
        <article className="review-card" key={submission.id}>
          <div className="review-student">
            <span className="avatar">{initials(submission.profiles?.full_name || "Student")}</span>
            <div><strong>{submission.profiles?.full_name || "Student"}</strong><small>{submission.profiles?.section || "Student"} · Submitted {formatDate(submission.submitted_at, true)}</small></div>
            <span className={`status-badge ${submission.score === null ? "status-pending" : "status-graded"}`}>{submission.score === null ? "Needs review" : `${submission.score} pts`}</span>
          </div>
          {submission.content && <div className="student-answer"><span className="eyebrow">THEIR RESPONSE</span><p>{submission.content}</p></div>}
          {submission.attachment_url && links[submission.id] && <a className="attachment-link" href={links[submission.id]} target="_blank" rel="noreferrer"><ArrowDownToLine size={16} /> View student attachment <ArrowUpRight size={14} /></a>}
          <form className="grade-form" onSubmit={(event) => void grade(event, submission)}>
            <label className="field-label score-field">Score<input name="score" type="number" step="0.5" min="0" placeholder="e.g. 10" defaultValue={submission.score ?? ""} required /></label>
            <label className="field-label feedback-field">Feedback<textarea name="feedback" rows={2} placeholder="Share a helpful thought…" defaultValue={submission.feedback ?? ""} /></label>
            <button type="submit" className="button button-primary grade-button" disabled={busyId === submission.id}>{busyId === submission.id ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Save grade</button>
          </form>
        </article>
      ))}</div>
    )}
    <div className="modal-actions"><button className="button button-secondary" onClick={onClose}>Done</button></div>
  </Modal>;
}

function StudentActivity({
  activity,
  userId,
  onClose,
  onSubmitted,
  onError,
}: {
  activity: Activity;
  userId: string;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const submission = activity.submissions[0];
  const [content, setContent] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [resourceUrl, setResourceUrl] = useState("");
  const [submissionUrl, setSubmissionUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    async function getLinks() {
      if (activity.attachment_url) {
        if (activity.attachment_url.startsWith("http")) setResourceUrl(activity.attachment_url);
        else {
          const { data, error: linkError } = await supabase!.storage.from("activity-attachments").createSignedUrl(activity.attachment_url, 3600);
          if (linkError) onError(linkError.message);
          else if (data && !cancelled) setResourceUrl(data.signedUrl);
        }
      }
      if (submission?.attachment_url) {
        if (submission.attachment_url.startsWith("http")) setSubmissionUrl(submission.attachment_url);
        else {
          const { data, error: linkError } = await supabase!.storage.from("student-submissions").createSignedUrl(submission.attachment_url, 3600);
          if (linkError) onError(linkError.message);
          else if (data && !cancelled) setSubmissionUrl(data.signedUrl);
        }
      }
      if (!cancelled && submission?.content) setContent(submission.content);
    }
    void getLinks();
    return () => { cancelled = true; };
  }, [activity.attachment_url, onError, submission]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (!file && !externalLink.trim() && !content.trim()) {
      setFormError("Add a written response, a link, or an attachment before submitting.");
      return;
    }
    if (submission && (!activity.allow_resubmissions || submission.score !== null)) return;
    setBusy(true);
    setFormError("");
    try {
      let attachmentUrl = externalLink.trim() || null;
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw new Error("Please choose a file smaller than 10 MB.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const path = `${userId}/${activity.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("student-submissions").upload(path, file, { upsert: false });
        if (uploadError) throw uploadError;
        attachmentUrl = path;
      }
      const values = { content: content.trim() || null, attachment_url: attachmentUrl, submitted_at: new Date().toISOString() };
      const result = submission
        ? await supabase.from("submissions").update(values).eq("id", submission.id)
        : await supabase.from("submissions").insert({ activity_id: activity.id, student_id: userId, ...values });
      if (result.error) throw result.error;
      await onSubmitted();
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "Could not submit your work.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Activity details" onClose={onClose} wide>
    <div className="student-detail">
      <div className="detail-topline"><span className="subject-pill">{activity.subject}</span><span className="due-chip"><Clock3 size={14} />{dueLabel(activity.due_at)}</span></div>
      <h2>{activity.title}</h2>
      <p className="detail-instructions">{activity.instructions}</p>
      <div className="detail-meta"><span><Clock3 size={15} /> Due {formatDate(activity.due_at, true)}</span>{activity.allow_resubmissions && <span><CheckCircle2 size={15} /> Resubmissions allowed</span>}</div>
      {resourceUrl && <a className="attachment-link resource-link" href={resourceUrl} target="_blank" rel="noreferrer"><ArrowDownToLine size={16} /> Open activity resource <ArrowUpRight size={14} /></a>}
      {submission?.score !== null && submission && (
        <div className="grade-feedback"><div><span className="eyebrow">YOUR GRADE</span><strong>{submission.score} <small>points</small></strong></div>{submission.feedback && <p>“{submission.feedback}”</p>}</div>
      )}
      {submission && (!activity.allow_resubmissions || submission.score !== null) ? (
        <div className="submitted-box"><CheckCircle2 size={18} /><div><strong>{submission.score === null ? "Your work has been submitted" : "This activity has been graded"}</strong><p>{submission.score === null ? "Your response is safely with your teacher." : "Your grade and feedback are above."}</p></div></div>
      ) : (
        <form className="student-submit-form" onSubmit={(event) => void submit(event)}>
          <h3>{submission ? "Update your work" : "Your submission"}</h3>
          {formError && <ErrorMessage>{formError}</ErrorMessage>}
          <label className="field-label">Written response <span className="optional">Optional if adding a link or file</span><textarea rows={5} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Take your time. What would you like your teacher to know?" /></label>
          <label className="field-label">Share a link <span className="optional">Optional</span><input type="url" value={externalLink} onChange={(event) => setExternalLink(event.target.value)} placeholder="https://" /></label>
          <div className="field-label">Attach your work <span className="optional">Optional · up to 10 MB</span>
            <label className="file-pick submit-file"><Paperclip size={17} /><span>{file?.name || "Choose a PDF, document, or image"}</span><input type="file" accept=".pdf,.doc,.docx,.pptx,.xlsx,image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          </div>
          <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Maybe later</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Send size={16} />}{submission ? "Save resubmission" : "Submit work"}</button></div>
        </form>
      )}
    </div>
  </Modal>;
}

function SetupScreen() {
  return <main className="setup-page">
    <div className="setup-card">
      <span className="brand-mark"><Sparkles size={18} /></span>
      <span className="eyebrow">ONE QUICK SETUP</span>
      <h1>Your classroom is almost ready.</h1>
      <p>Add your Supabase project keys to connect Gather to your classroom.</p>
      <div className="setup-code"><code>NEXT_PUBLIC_SUPABASE_URL=https://…</code><code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=…</code></div>
      <p className="setup-foot">Copy <code>.env.local.example</code> to <code>.env.local</code>, fill in the values, then restart <code>npm run dev</code>.</p>
    </div>
  </main>;
}

function LoadingScreen() {
  return <main className="loading-screen"><span className="brand-mark"><Sparkles size={18} /></span><LoaderCircle className="spin" size={22} /><span>Getting your classroom ready…</span></main>;
}
