'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  CalendarEvent,
  ChatMessage,
  FollowUpSuggestion,
  INITIAL_EVENTS,
  INITIAL_FOLLOW_UPS,
  INITIAL_MEETINGS,
  INITIAL_MESSAGES,
  INITIAL_SETTINGS,
  INITIAL_TASKS,
  INITIAL_TEAM,
  Meeting,
  ExtractedTask,
  Task,
  TeamMember,
  UserSettings,
} from './mock-data';
import { getInitials } from './format';
import { clearTokens, getAccessToken, getRefreshToken } from './api/client';
import {
  BackendUser,
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  updateMyProfile,
} from './api/auth';
import { createTeam, listTeamMembers, listTeams } from './api/teams';
import {
  confirmMeetingTasks,
  getMeetingTranscript,
  listMeetings,
  listReviewTasks,
  patchReviewTask,
  rejectMeetingTasks,
} from './api/meetings';
import { completeTask, createTask, deleteTask, listTasks, updateTask } from './api/tasks';
import {
  BackendNotification,
  listIntegrations,
  listNotifications,
  markNotificationRead,
} from './api/notifications';
import {
  mapBackendMeeting,
  mapBackendMember,
  mapBackendTask,
  mapMeetingToCalendarEvent,
  mapPriorityToBackend,
  mapTaskStatusToBackend,
} from './api/mappers';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'success' | 'info' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  href?: string;
}

export interface VoiceOverlayState {
  isOpen: boolean;
  status: 'idle' | 'listening' | 'processing' | 'error';
  errorMessage?: string;
  interimText: string;
  triggeredBy: 'hotkey' | 'button';
}

export interface MeetingRecorderState {
  status: 'idle' | 'starting' | 'recording' | 'processing' | 'needs_picker';
  mode: 'offline' | 'online';
  title: string;
  language: string;
  seconds: number;
  pipelineStep: number | null;
  hasSystemAudio: boolean;
  hasMicAudio: boolean;
  error: string | null;
  onMeetingCreated?: (meetingId: string) => void;
}

interface HuddlePilotState {
  // Backend Auth & Sync State
  isAuthenticated: boolean;
  authUser: BackendUser | null;
  activeTeamId: string | null;
  isSyncing: boolean;
  notifications: BackendNotification[];

  // UI / Domain State
  personaId: string;
  team: TeamMember[];
  tasks: Task[];
  meetings: Meeting[];
  events: CalendarEvent[];
  followUps: FollowUpSuggestion[];
  settings: UserSettings;
  messages: ChatMessage[];
  composerDraft: string;
  toasts: ToastItem[];
  voiceOverlay: VoiceOverlayState;
  meetingRecorder: MeetingRecorderState;
  hasHydrated: boolean;

  setHasHydrated: (v: boolean) => void;
  setPersona: (id: string) => void;

  // Backend Auth & Hydration
  loginWithBackend: (email: string, password: string) => Promise<void>;
  registerWithBackend: (payload: {
    full_name: string;
    email: string;
    password: string;
    preferred_language?: 'en' | 'kn';
  }) => Promise<void>;
  logoutFromBackend: () => Promise<void>;
  hydrateFromBackend: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationReadBackend: (id: string) => Promise<void>;

  // Tasks
  addTask: (task: Omit<Task, 'id'>) => Task;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => Task | undefined;
  restoreTask: (task: Task) => void;

  // Meetings
  addMeeting: (meeting: Omit<Meeting, 'id'>) => Meeting;
  updateExtractedTask: (meetingId: string, taskId: string, patch: Partial<ExtractedTask>) => void;
  confirmExtractedTask: (meetingId: string, taskId: string) => void;
  discardExtractedTask: (meetingId: string, taskId: string) => void;
  confirmAllMeetingTasks: (meetingId: string) => void;

  // Calendar
  addEvent: (event: Omit<CalendarEvent, 'id'>) => CalendarEvent;
  updateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;
  markFollowUpAdded: (id: string) => void;

  // Team
  addTeamMember: (member: Omit<TeamMember, 'id' | 'initials'>) => TeamMember;
  updateTeamMember: (id: string, patch: Partial<TeamMember>) => void;

  // Settings
  updateSettings: (patch: Partial<UserSettings>) => void;

  // Assistant
  addMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => ChatMessage;
  setComposerDraft: (text: string) => void;

  // Toasts
  addToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;

  // Voice overlay
  setVoiceOverlay: (patch: Partial<VoiceOverlayState>) => void;

  // Global meeting recorder
  setMeetingRecorder: (patch: Partial<MeetingRecorderState>) => void;
}

export const useHuddleStore = create<HuddlePilotState>()(
  persist(
    (set, get) => ({
      isAuthenticated: false,
      authUser: null,
      activeTeamId: null,
      isSyncing: false,
      notifications: [],

      personaId: 'rahul',
      team: INITIAL_TEAM,
      tasks: INITIAL_TASKS,
      meetings: INITIAL_MEETINGS,
      events: INITIAL_EVENTS,
      followUps: INITIAL_FOLLOW_UPS,
      settings: INITIAL_SETTINGS,
      messages: INITIAL_MESSAGES,
      composerDraft: '',
      toasts: [],
      voiceOverlay: {
        isOpen: false,
        status: 'idle',
        interimText: '',
        triggeredBy: 'button',
      },
      meetingRecorder: {
        status: 'idle',
        mode: 'offline',
        title: 'New Meeting',
        language: 'Auto / Mixed Multilingual',
        seconds: 0,
        pipelineStep: null,
        hasSystemAudio: false,
        hasMicAudio: false,
        error: null,
      },
      hasHydrated: false,

      setHasHydrated: (v) => set({ hasHydrated: v }),
      setPersona: (id) => set({ personaId: id }),

      loginWithBackend: async (email, password) => {
        const res = await loginUser({ email, password });
        set({ isAuthenticated: true, authUser: res.user, personaId: res.user.id });
        await get().hydrateFromBackend();
      },

      registerWithBackend: async (payload) => {
        const res = await registerUser(payload);
        set({ isAuthenticated: true, authUser: res.user, personaId: res.user.id });
        // Ensure user has at least one team
        const teams = await listTeams();
        if (teams.length === 0) {
          await createTeam({ name: `${res.user.full_name.split(' ')[0]}'s Team`, organization_name: 'HuddlePilot' });
        }
        await get().hydrateFromBackend();
      },

      logoutFromBackend: async () => {
        await logoutUser(getRefreshToken());
        set({
          isAuthenticated: false,
          authUser: null,
          activeTeamId: null,
          notifications: [],
          personaId: 'rahul',
          team: INITIAL_TEAM,
          tasks: INITIAL_TASKS,
          meetings: INITIAL_MEETINGS,
          events: INITIAL_EVENTS,
        });
      },

      hydrateFromBackend: async () => {
        if (!getAccessToken()) return;
        set({ isSyncing: true });
        try {
          const user = await getCurrentUser();
          let teams = await listTeams();
          if (teams.length === 0) {
            const created = await createTeam({
              name: `${user.full_name.split(' ')[0]}'s Workspace`,
              organization_name: 'HuddlePilot',
            });
            teams = [created];
          }
          const activeTeam = teams[0];

          const [membersRaw, meetingsRes, tasksRes, notifsRes, integrations] = await Promise.all([
            listTeamMembers(activeTeam.id),
            listMeetings(activeTeam.id),
            listTasks({ team_id: activeTeam.id }),
            listNotifications(false),
            listIntegrations().catch(() => []),
          ]);

          const mappedTeam = membersRaw.map(mapBackendMember);
          const meetingTitleMap: Record<string, string> = {};
          for (const m of meetingsRes.items) {
            meetingTitleMap[m.id] = m.title;
          }

          // Fetch transcript & review tasks for up to 10 most recent meetings
          const detailedMeetings = await Promise.all(
            meetingsRes.items.slice(0, 10).map(async (m) => {
              const [trRes, revTasks] = await Promise.all([
                getMeetingTranscript(m.id).catch(() => ({ segments: [] })),
                listReviewTasks(m.id).catch(() => []),
              ]);
              return mapBackendMeeting(m, trRes.segments, revTasks);
            })
          );

          const mappedTasks = tasksRes.items
            .filter((t) => t.review_status === 'APPROVED' && t.status !== 'CANCELLED')
            .map((t) => mapBackendTask(t, meetingTitleMap));

          const meetingEvents = meetingsRes.items
            .map(mapMeetingToCalendarEvent)
            .filter((e): e is CalendarEvent => e !== null);

          const googleInt = integrations.find((i) => i.provider === 'GOOGLE');

          set((s) => ({
            isAuthenticated: true,
            authUser: user,
            activeTeamId: activeTeam.id,
            personaId: user.id,
            team: mappedTeam,
            meetings: detailedMeetings,
            tasks: mappedTasks,
            events: meetingEvents,
            notifications: notifsRes.items,
            settings: {
              ...s.settings,
              timezone: user.timezone || s.settings.timezone,
              preferredLanguage: user.preferred_language === 'kn' ? 'kn-IN' : 'en-IN',
              googleAccountConnected: Boolean(googleInt && googleInt.connection_status === 'CONNECTED'),
              googleAccountEmail: googleInt?.external_account_email || user.email,
            },
          }));
        } catch {
          clearTokens();
          set({ isAuthenticated: false, authUser: null });
        } finally {
          set({ isSyncing: false });
        }
      },

      refreshNotifications: async () => {
        if (!get().isAuthenticated) return;
        try {
          const res = await listNotifications(false);
          set({ notifications: res.items });
        } catch {
          // ignore
        }
      },

      markNotificationReadBackend: async (id) => {
        if (!get().isAuthenticated) return;
        try {
          await markNotificationRead(id);
          set((s) => ({
            notifications: s.notifications.map((n) =>
              n.id === id ? { ...n, read_at: new Date().toISOString() } : n
            ),
          }));
        } catch {
          // ignore
        }
      },

      addTask: (taskData) => {
        const tempId = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newTask: Task = { ...taskData, id: tempId };
        set((s) => ({ tasks: [newTask, ...s.tasks] }));

        const { isAuthenticated, activeTeamId } = get();
        if (isAuthenticated && activeTeamId) {
          createTask({
            team_id: activeTeamId,
            title: taskData.title,
            description: taskData.description,
            primary_assignee_id: taskData.assigneeId,
            priority: mapPriorityToBackend(taskData.priority),
            deadline: taskData.deadline,
            estimated_duration: taskData.durationMinutes,
          })
            .then((created) => {
              const mapped = mapBackendTask(created);
              set((s) => ({
                tasks: s.tasks.map((t) => (t.id === tempId ? mapped : t)),
              }));
            })
            .catch(() => {
              get().addToast({ title: 'Failed to save task to backend', variant: 'error' });
            });
        }
        return newTask;
      },

      updateTask: (id, patch) => {
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }));

        const { isAuthenticated } = get();
        if (isAuthenticated && !id.startsWith('t-')) {
          if (patch.status === 'completed') {
            completeTask(id)
              .then((res) => {
                if (res.unlocked_tasks.length > 0) {
                  get().addToast({
                    title: `${res.unlocked_tasks.length} dependent task(s) unlocked`,
                    variant: 'info',
                  });
                  get().hydrateFromBackend();
                }
              })
              .catch(() => {
                get().addToast({ title: 'Could not complete task (may be blocked)', variant: 'error' });
                get().hydrateFromBackend();
              });
          } else {
            const backendPatch: Record<string, unknown> = {};
            if (patch.title !== undefined) backendPatch.title = patch.title;
            if (patch.description !== undefined) backendPatch.description = patch.description;
            if (patch.priority !== undefined) backendPatch.priority = mapPriorityToBackend(patch.priority);
            if (patch.deadline !== undefined) backendPatch.deadline = patch.deadline;
            if (patch.status !== undefined) backendPatch.status = mapTaskStatusToBackend(patch.status);
            if (Object.keys(backendPatch).length > 0) {
              updateTask(id, backendPatch).catch(() => {
                get().addToast({ title: 'Failed to update task on backend', variant: 'error' });
              });
            }
          }
        }
      },

      deleteTask: (id) => {
        const existing = get().tasks.find((t) => t.id === id);
        if (!existing) return undefined;
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));
        if (get().isAuthenticated && !id.startsWith('t-')) {
          deleteTask(id).catch(() => {
            get().addToast({ title: 'Delete failed (requires Team Lead / Admin role)', variant: 'error' });
            get().hydrateFromBackend();
          });
        }
        return existing;
      },

      restoreTask: (task) =>
        set((s) => ({
          tasks: [task, ...s.tasks],
        })),

      addMeeting: (meetingData) => {
        const newMeeting: Meeting = {
          ...meetingData,
          id: (meetingData as { id?: string }).id || `m-${Date.now()}`,
        };
        set((s) => ({ meetings: [newMeeting, ...s.meetings] }));
        return newMeeting;
      },

      updateExtractedTask: (meetingId, taskId, patch) => {
        set((s) => ({
          meetings: s.meetings.map((m) =>
            m.id === meetingId
              ? {
                  ...m,
                  extractedTasks: m.extractedTasks.map((et) =>
                    et.id === taskId ? { ...et, ...patch } : et
                  ),
                }
              : m
          ),
        }));
        if (get().isAuthenticated && !meetingId.startsWith('m-')) {
          const backendPatch: Record<string, unknown> = {};
          if (patch.title !== undefined) backendPatch.title = patch.title;
          if (patch.assigneeId !== undefined) backendPatch.primary_assignee_id = patch.assigneeId;
          if (patch.deadline !== undefined) backendPatch.deadline = patch.deadline;
          if (patch.priority !== undefined) backendPatch.priority = mapPriorityToBackend(patch.priority);
          patchReviewTask(meetingId, taskId, backendPatch).catch(() => {});
        }
      },

      confirmExtractedTask: (meetingId, taskId) => {
        const meeting = get().meetings.find((m) => m.id === meetingId);
        const et = meeting?.extractedTasks.find((t) => t.id === taskId);
        if (!meeting || !et || et.status === 'confirmed') return;

        if (get().isAuthenticated && !meetingId.startsWith('m-')) {
          confirmMeetingTasks(meetingId, [taskId])
            .then(() => get().hydrateFromBackend())
            .catch(() => get().addToast({ title: 'Failed to confirm task on backend', variant: 'error' }));
          return;
        }

        get().addTask({
          title: et.title,
          assigneeId: et.assigneeId,
          deadline: et.deadline,
          durationMinutes: et.durationMinutes,
          priority: et.priority,
          status: 'pending',
          fromMeeting: meeting.title,
        });

        set((s) => ({
          meetings: s.meetings.map((m) =>
            m.id === meetingId
              ? {
                  ...m,
                  extractedTasks: m.extractedTasks.map((item) =>
                    item.id === taskId ? { ...item, status: 'confirmed' } : item
                  ),
                }
              : m
          ),
        }));
      },

      discardExtractedTask: (meetingId, taskId) => {
        set((s) => ({
          meetings: s.meetings.map((m) =>
            m.id === meetingId
              ? {
                  ...m,
                  extractedTasks: m.extractedTasks.map((item) =>
                    item.id === taskId ? { ...item, status: 'discarded' } : item
                  ),
                }
              : m
          ),
        }));
        if (get().isAuthenticated && !meetingId.startsWith('m-')) {
          rejectMeetingTasks(meetingId, [taskId]).catch(() => {});
        }
      },

      confirmAllMeetingTasks: (meetingId) => {
        const meeting = get().meetings.find((m) => m.id === meetingId);
        if (!meeting) return;
        const pendingIds = meeting.extractedTasks.filter((et) => et.status === 'pending').map((et) => et.id);

        if (get().isAuthenticated && !meetingId.startsWith('m-') && pendingIds.length > 0) {
          confirmMeetingTasks(meetingId, pendingIds)
            .then(() => get().hydrateFromBackend())
            .catch(() => get().addToast({ title: 'Failed to confirm meeting tasks', variant: 'error' }));
          return;
        }

        for (const et of meeting.extractedTasks) {
          if (et.status === 'pending') {
            get().addTask({
              title: et.title,
              assigneeId: et.assigneeId,
              deadline: et.deadline,
              durationMinutes: et.durationMinutes,
              priority: et.priority,
              status: 'pending',
              fromMeeting: meeting.title,
            });
          }
        }
        set((s) => ({
          meetings: s.meetings.map((m) =>
            m.id === meetingId
              ? {
                  ...m,
                  status: 'Confirmed',
                  extractedTasks: m.extractedTasks.map((et) =>
                    et.status === 'pending' ? { ...et, status: 'confirmed' } : et
                  ),
                }
              : m
          ),
        }));
      },

      addEvent: (eventData) => {
        const newEvent: CalendarEvent = {
          ...eventData,
          id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        };
        set((s) => ({ events: [...s.events, newEvent] }));
        return newEvent;
      },

      updateEvent: (id, patch) =>
        set((s) => ({
          events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        })),

      deleteEvent: (id) =>
        set((s) => ({
          events: s.events.filter((e) => e.id !== id),
        })),

      markFollowUpAdded: (id) =>
        set((s) => ({
          followUps: s.followUps.map((f) =>
            f.id === id ? { ...f, addedToCalendar: true } : f
          ),
        })),

      addTeamMember: (memberData) => {
        const newMember: TeamMember = {
          ...memberData,
          id: memberData.name.toLowerCase().replace(/[^a-z0-9]/g, '') + '-' + Date.now().toString().slice(-3),
          initials: getInitials(memberData.name),
        };
        set((s) => ({ team: [...s.team, newMember] }));
        return newMember;
      },

      updateTeamMember: (id, patch) =>
        set((s) => ({
          team: s.team.map((m) =>
            m.id === id
              ? {
                  ...m,
                  ...patch,
                  initials: patch.name ? getInitials(patch.name) : m.initials,
                }
              : m
          ),
        })),

      updateSettings: (patch) => {
        set((s) => ({
          settings: { ...s.settings, ...patch },
        }));
        if (get().isAuthenticated) {
          const backendPatch: Record<string, unknown> = {};
          if (patch.timezone) backendPatch.timezone = patch.timezone;
          if (patch.preferredLanguage) {
            backendPatch.preferred_language = patch.preferredLanguage.startsWith('kn') ? 'kn' : 'en';
          }
          if (Object.keys(backendPatch).length > 0) {
            updateMyProfile(backendPatch).catch(() => {});
          }
        }
      },

      addMessage: (msg) => {
        const newMsg: ChatMessage = {
          ...msg,
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
        };
        set((s) => ({ messages: [...s.messages, newMsg] }));
        return newMsg;
      },

      setComposerDraft: (text) => set({ composerDraft: text }),

      addToast: (toast) => {
        const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
        setTimeout(() => {
          get().dismissToast(id);
        }, 4500);
        return id;
      },

      dismissToast: (id) =>
        set((s) => ({
          toasts: s.toasts.filter((t) => t.id !== id),
        })),

      setVoiceOverlay: (patch) =>
        set((s) => ({
          voiceOverlay: { ...s.voiceOverlay, ...patch },
        })),

      setMeetingRecorder: (patch) =>
        set((s) => ({
          meetingRecorder: { ...s.meetingRecorder, ...patch },
        })),
    }),
    {
      name: 'huddlepilot-store-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        personaId: state.personaId,
        team: state.team,
        tasks: state.tasks,
        meetings: state.meetings,
        events: state.events,
        followUps: state.followUps,
        settings: state.settings,
        messages: state.messages,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
