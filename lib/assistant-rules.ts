import { CalendarEvent, Task } from './mock-data';
import { addDays, format } from 'date-fns';

export interface AssistantRuleResult {
  reply: string;
  language: string;
  createdEvent?: Omit<CalendarEvent, 'id'>;
  createdTask?: Omit<Task, 'id'>;
  recordingCommand?: {
    action: 'start' | 'stop';
    mode: 'online' | 'offline';
    title?: string;
  };
  actionCard?: {
    type: 'event_created' | 'task_created';
    title: string;
    meta: string;
  };
}

function hasKannada(text: string): boolean {
  return /[\u0C80-\u0CFF]/.test(text);
}

function hasHindi(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

export function evaluateAssistantCommand(
  input: string,
  context: {
    personaId: string;
    personaName: string;
    tasks: Task[];
    events: CalendarEvent[];
  }
): AssistantRuleResult {
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');

  // 1. Kannada chip or Kannada input
  if (hasKannada(trimmed)) {
    return {
      reply:
        'ಖಂಡಿತ! ನಾಳೆ ಬೆಳಿಗ್ಗೆ 10:00 AM ಗೆ "ಪ್ರಾಜೆಕ್ಟ್ ಮೀಟಿಂಗ್" ಅನ್ನು Google Calendar ನಲ್ಲಿ ಶೆಡ್ಯೂಲ್ ಮಾಡಲಾಗಿದೆ.',
      language: 'kn-IN',
      createdEvent: {
        title: 'ಪ್ರಾಜೆಕ್ಟ್ ಮೀಟಿಂಗ್ (Project Meeting)',
        date: tomorrowStr,
        startTime: '10:00',
        endTime: '10:45',
        source: 'huddlepilot',
        status: 'Confirmed',
        attendees: [context.personaName, 'Priya Nair', 'Ananya Rao'],
        location: 'Google Meet',
      },
      actionCard: {
        type: 'event_created',
        title: 'ಪ್ರಾಜೆಕ್ಟ್ ಮೀಟಿಂಗ್ (Project Meeting)',
        meta: `${tomorrowStr} · 10:00 AM – 10:45 AM IST`,
      },
    };
  }

  // 2. Hindi chip or Hindi input
  if (hasHindi(trimmed)) {
    return {
      reply:
        'ठीक है! कल के लिए Rahul Sharma को "Project deployment" टास्क असाइन कर दिया गया है (प्राथमिकता: High)।',
      language: 'hi-IN',
      createdTask: {
        title: 'Project deployment और पोस्ट-डिप्लॉयमेंट वेरिफिकेशन पूरा करें',
        assigneeId: 'rahul',
        deadline: `${tomorrowStr}T17:00:00+05:30`,
        durationMinutes: 60,
        priority: 'High',
        status: 'pending',
        fromMeeting: 'AI Assistant',
      },
      actionCard: {
        type: 'task_created',
        title: 'Project deployment और पोस्ट-डिप्लॉयमेंट वेरिफिकेशन पूरा करें',
        meta: 'Assigned to Rahul Sharma · High priority',
      },
    };
  }

  // 2b. Stop meeting recording command
  const isStopRecordingCmd =
    /\b(stop|end|finish)\s+(the\s+)?(meeting\s+recording|recording|meeting)\b/.test(lower);
  if (isStopRecordingCmd) {
    return {
      reply: 'Stopping the meeting recording and processing the transcript now.',
      language: 'en-IN',
      recordingCommand: {
        action: 'stop',
        mode: 'online',
      },
    };
  }

  // 2c. Start meeting recording command (Ctrl+Space voice command)
  const isStartRecordingCmd =
    /\b(start|begin|record|capture)\s+(the\s+|a\s+|an\s+)?(online\s+|offline\s+)?(meeting|recording|zoom|teams|microsoft\s*teams|google\s*meet|meet|system\s*audio)\b/.test(
      lower
    ) ||
    /\brecord\s+(this|my|current)\s+(meeting|call|session)\b/.test(lower) ||
    /\bstart\s+recording\b/.test(lower);

  if (isStartRecordingCmd && !lower.includes('schedule') && !lower.includes('book')) {
    const isOffline =
      /\b(offline|microphone|mic\s*only|in-person|in\s*person|room)\b/.test(lower);
    const mode: 'online' | 'offline' = isOffline ? 'offline' : 'online';
    const platformMatch = lower.match(/\b(zoom|microsoft\s*teams|teams|google\s*meet)\b/);
    const platformLabel = platformMatch
      ? platformMatch[1].replace(/\b\w/g, (c) => c.toUpperCase())
      : null;
    const title = platformLabel
      ? `${platformLabel} Meeting`
      : mode === 'online'
      ? 'Online Meeting'
      : 'Offline Meeting';

    return {
      reply:
        mode === 'online'
          ? `Starting ${title} recording. Select your Zoom, Teams, Google Meet window, or Entire Screen with system audio in the browser prompt.`
          : `Starting offline microphone recording for "${title}".`,
      language: 'en-IN',
      recordingCommand: {
        action: 'start',
        mode,
        title,
      },
    };
  }

  // 3. Availability check
  if (lower.includes('free') || lower.includes('available') || lower.includes('availability')) {
    const todayEvents = context.events.filter((e) => e.date === todayStr);
    if (todayEvents.length === 0) {
      return {
        reply: `Yes, ${context.personaName.split(' ')[0]}, you are completely free today at 3:00 PM! No meetings are currently on your calendar for today.`,
        language: 'en-IN',
      };
    }
    const atThree = todayEvents.find((e) => e.startTime <= '15:00' && e.endTime > '15:00');
    if (atThree) {
      return {
        reply: `You have "${atThree.title}" from ${atThree.startTime} to ${atThree.endTime} today. Would you like me to find another slot?`,
        language: 'en-IN',
      };
    }
    return {
      reply: `Yes, you are free at 3:00 PM today. You have ${todayEvents.length} other event(s) earlier/later in the day.`,
      language: 'en-IN',
    };
  }

  // 4. Overdue tasks
  if (lower.includes('overdue') || lower.includes('pending') || lower.includes('tasks')) {
    const myPending = context.tasks.filter(
      (t) => t.assigneeId === context.personaId && t.status !== 'completed'
    );
    if (myPending.length === 0) {
      return {
        reply: `Great news, ${context.personaName.split(' ')[0]}! You have no overdue or pending tasks right now.`,
        language: 'en-IN',
      };
    }
    const topThree = myPending
      .slice(0, 3)
      .map((t, idx) => `${idx + 1}. ${t.title} (${t.priority})`)
      .join('\n');
    return {
      reply: `You currently have ${myPending.length} pending/overdue tasks. Top items:\n${topThree}`,
      language: 'en-IN',
    };
  }

  // 5. Schedule meeting
  if (lower.includes('schedule') || lower.includes('meeting') || lower.includes('book')) {
    const title = lower.includes('project review')
      ? 'Project Review Meeting'
      : 'Team Follow-up Sync';
    return {
      reply: `Done! I've scheduled "${title}" for tomorrow at 10:00 AM IST on your calendar.`,
      language: 'en-IN',
      createdEvent: {
        title,
        date: tomorrowStr,
        startTime: '10:00',
        endTime: '10:45',
        source: 'huddlepilot',
        status: 'Confirmed',
        attendees: [context.personaName, 'Priya Nair', 'Ananya Rao'],
        location: 'Google Meet',
      },
      actionCard: {
        type: 'event_created',
        title,
        meta: `${tomorrowStr} · 10:00 AM – 10:45 AM IST`,
      },
    };
  }

  // 6. Assign task
  if (lower.includes('assign') || lower.includes('task') || lower.includes('remind')) {
    const title = trimmed.length > 10 ? trimmed : 'Follow up on sprint deliverables';
    return {
      reply: `Task created and assigned to ${context.personaName}: "${title}".`,
      language: 'en-IN',
      createdTask: {
        title,
        assigneeId: context.personaId,
        deadline: `${tomorrowStr}T17:00:00+05:30`,
        durationMinutes: 45,
        priority: 'Medium',
        status: 'pending',
        fromMeeting: 'AI Assistant',
      },
      actionCard: {
        type: 'task_created',
        title,
        meta: `Assigned to ${context.personaName} · Medium priority`,
      },
    };
  }

  // Default helpful response
  return {
    reply: `Got it: "${trimmed}". I can help you check availability, schedule meetings, or list and assign tasks — try asking "What are my overdue tasks?" or "Schedule a project review meeting tomorrow at 10 AM".`,
    language: 'en-IN',
  };
}
