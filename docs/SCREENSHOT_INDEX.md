# FocusFlow AI — Screenshot Index

This index catalog documents all real visual records of the FocusFlow AI web application. Every screenshot represents an authentic visual capture of the running production/development interface.

| Relative Path | Feature Area | Screen / View State | Description & Key UI Elements Demonstrated |
| :--- | :--- | :--- | :--- |
| `docs/screenshots/authentication/landing.png` (also `docs/screenshots/landing.png`) | Public Landing | Marketing & Product Introduction | Hero section showcasing FocusFlow AI value proposition, "Start Free" CTA, unified workspace teaser, and key feature value cards. |
| `docs/screenshots/authentication/login.png` (also `docs/screenshots/sign-in.png`) | Authentication | Sign In Form (`/auth`) | Email and password input fields, validation states, "Forgot password?" recovery trigger, OAuth/magic-link hooks, and secure sign-in submission button. |
| `docs/screenshots/authentication/registration.png` (also `docs/screenshots/sign-up.png`) | Authentication | Sign Up Form (`/auth`) | Registration card with email input, password complexity requirements (minimum 8 characters, uppercase, lowercase, numbers, symbols), and account creation CTA. |
| `docs/screenshots/authentication/forgot-password.png` (also `docs/screenshots/forgot-password.png`) | Authentication | Password Recovery (`/auth/recovery`) | Password reset request interface explaining email delivery flow, instructions, and secure recovery link transmission. |
| `docs/screenshots/dashboard/overview.png` (also `docs/screenshots/dashboard.png`) | Dashboard | Central Command Hub (`/dashboard`) | 7-day FocusFlow Score card (0–100), daily productivity breakdown metrics (Consistency, Focus, Wellness, Distraction), Quick Log button, and recent activities ledger. |
| `docs/screenshots/tasks/task-list.png` (also `docs/screenshots/tasks.png`) | Task Management | Task Execution (`/tasks`) | Active vs. completed task cards, priority badges (High, Medium, Low), estimated duration chips (Hours & Minutes), due dates, and inline completion checkboxes. |
| `docs/screenshots/goals/goal-progress.png` (also `docs/screenshots/goals.png`) | Goal Tracking | Goals & Milestones (`/goals`) | Goal cards displaying target minutes vs. logged time, daily/weekly frequency badges, category grouping, and real-time percentage progress bars. |
| `docs/screenshots/habits/habit-calendar.png` (also `docs/screenshots/habits.png`) | Habit Tracking | Habit Routines & Streaks (`/habits`) | Pre-seeded habit catalog selector, user habit tracking cards, streak flame counter, and interactive daily completion toggles. |
| `docs/screenshots/ai-coach/chat-conversation.png` (also `docs/screenshots/ai-coach.png`) | AI Coach | Grounded Mentorship (`/coach`) | Conversational chat interface grounded in the user's last 30-day productivity data, activity summaries, top distractions, and personalized recommendations powered by Google Gemini. |
| `docs/screenshots/reports/weekly-report.png` (also `docs/screenshots/reports.png`) | Analytics | Reports & Insights (`/insights`) | Visual charts showing category time distribution (Deep Work, Learning, Fitness, Wellness, Entertainment), productivity trends, and distraction analysis. |
| `docs/screenshots/profile/profile-overview.png` (also `docs/screenshots/profile.png`) | Profile | User Profile & Archetype (`/settings`) | User identity, assigned productivity persona (e.g., "Consistent Grinder", "Balanced Performer", "Deep Learner"), and lifetime statistics. |
| `docs/screenshots/settings/preferences.png` (also `docs/screenshots/settings.png`) | Settings | App Settings & Preferences (`/settings`) | Theme toggle (Light / Dark mode), persona selection, session details, password update shortcuts, and security controls. |

## Notes on Inaccessible or Data-Gated Screens
Certain specialized routes in FocusFlow AI require accumulated historical activity data before rendering full visualizations:
- **FocusFlow Wrapped (`/_authenticated/wrapped`)**: Requires a minimum threshold of 30 active days of logged activities. Prior to 30 days, it renders a friendly empty-state progress indicator showing `X / 30 Days Collected`.
- **AI Productivity Simulator (`/_authenticated/simulator`)**: Requires a minimum baseline of 21 active days of logged activities to run predictive habit scenario simulations.
- **Life Story (`/_authenticated/story`)**: Requires completed weekly, monthly, or yearly periods to trigger the Gemini-powered chronological narrative synthesis.
- **Productivity DNA (`/_authenticated/dna`)**: Requires sufficient category diversity across multi-week periods to compute primary archetypes and evolutionary history.
