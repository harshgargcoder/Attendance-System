import { firebaseConfig } from '../firebase';

export const GOOGLE_INDIAN_CALENDAR_ID = 'en.indian#holiday@group.v.calendar.google.com';

// Built-in Google Indian Holidays & Festivals dataset (2025-2027)
// Acts as an immediate, offline-safe fallback alongside live Google Calendar API v3 sync.
export const BUILTIN_INDIAN_HOLIDAYS = [
  // 2025
  { date: '2025-01-01', title: "New Year's Day", type: 'Public Holiday' },
  { date: '2025-01-14', title: 'Makar Sankranti / Pongal', type: 'Festival Holiday' },
  { date: '2025-01-26', title: 'Republic Day', type: 'National Holiday' },
  { date: '2025-02-26', title: 'Maha Shivaratri', type: 'Festival Holiday' },
  { date: '2025-03-14', title: 'Holi', type: 'Festival Holiday' },
  { date: '2025-03-31', title: 'Eid-ul-Fitr (Ramzan Eid)', type: 'Festival Holiday' },
  { date: '2025-04-06', title: 'Ram Navami', type: 'Festival Holiday' },
  { date: '2025-04-10', title: 'Mahavir Jayanti', type: 'Festival Holiday' },
  { date: '2025-04-14', title: 'Dr. Ambedkar Jayanti / Vaisakhi', type: 'Public Holiday' },
  { date: '2025-04-18', title: 'Good Friday', type: 'Public Holiday' },
  { date: '2025-05-12', title: 'Buddha Purnima', type: 'Festival Holiday' },
  { date: '2025-06-07', title: 'Eid-ul-Adha (Bakrid)', type: 'Festival Holiday' },
  { date: '2025-07-06', title: 'Muharram', type: 'Festival Holiday' },
  { date: '2025-08-09', title: 'Raksha Bandhan', type: 'Festival Holiday' },
  { date: '2025-08-15', title: 'Independence Day', type: 'National Holiday' },
  { date: '2025-08-16', title: 'Janmashtami', type: 'Festival Holiday' },
  { date: '2025-08-27', title: 'Ganesh Chaturthi', type: 'Festival Holiday' },
  { date: '2025-09-05', title: 'Onam / Milad-un-Nabi', type: 'Festival Holiday' },
  { date: '2025-10-02', title: 'Gandhi Jayanti / Dussehra', type: 'National Holiday' },
  { date: '2025-10-20', title: 'Diwali (Deepavali)', type: 'Festival Holiday' },
  { date: '2025-10-22', title: 'Govardhan Puja', type: 'Festival Holiday' },
  { date: '2025-10-23', title: 'Bhai Dooj', type: 'Festival Holiday' },
  { date: '2025-11-05', title: 'Guru Nanak Jayanti', type: 'Festival Holiday' },
  { date: '2025-12-25', title: 'Christmas Day', type: 'Public Holiday' },

  // 2026
  { date: '2026-01-01', title: "New Year's Day", type: 'Public Holiday' },
  { date: '2026-01-14', title: 'Makar Sankranti / Pongal', type: 'Festival Holiday' },
  { date: '2026-01-23', title: 'Vasant Panchami', type: 'Festival Holiday' },
  { date: '2026-01-26', title: 'Republic Day', type: 'National Holiday' },
  { date: '2026-02-15', title: 'Maha Shivaratri', type: 'Festival Holiday' },
  { date: '2026-03-04', title: 'Holi', type: 'Festival Holiday' },
  { date: '2026-03-20', title: 'Eid-ul-Fitr (Ramzan Eid)', type: 'Festival Holiday' },
  { date: '2026-03-26', title: 'Ram Navami', type: 'Festival Holiday' },
  { date: '2026-03-31', title: 'Mahavir Jayanti', type: 'Festival Holiday' },
  { date: '2026-04-03', title: 'Good Friday', type: 'Public Holiday' },
  { date: '2026-04-14', title: 'Dr. Ambedkar Jayanti / Vaisakhi', type: 'Public Holiday' },
  { date: '2026-05-01', title: 'Buddha Purnima / Labour Day', type: 'Festival Holiday' },
  { date: '2026-05-27', title: 'Eid-ul-Adha (Bakrid)', type: 'Festival Holiday' },
  { date: '2026-06-26', title: 'Muharram', type: 'Festival Holiday' },
  { date: '2026-08-15', title: 'Independence Day', type: 'National Holiday' },
  { date: '2026-08-26', title: 'Onam / Milad-un-Nabi', type: 'Festival Holiday' },
  { date: '2026-08-28', title: 'Raksha Bandhan', type: 'Festival Holiday' },
  { date: '2026-09-04', title: 'Janmashtami', type: 'Festival Holiday' },
  { date: '2026-09-14', title: 'Ganesh Chaturthi', type: 'Festival Holiday' },
  { date: '2026-10-02', title: 'Gandhi Jayanti', type: 'National Holiday' },
  { date: '2026-10-20', title: 'Dussehra (Vijayadashami)', type: 'Festival Holiday' },
  { date: '2026-11-08', title: 'Diwali (Deepavali)', type: 'Festival Holiday' },
  { date: '2026-11-10', title: 'Govardhan Puja', type: 'Festival Holiday' },
  { date: '2026-11-11', title: 'Bhai Dooj', type: 'Festival Holiday' },
  { date: '2026-11-24', title: 'Guru Nanak Jayanti', type: 'Festival Holiday' },
  { date: '2026-12-25', title: 'Christmas Day', type: 'Public Holiday' },

  // 2027
  { date: '2027-01-01', title: "New Year's Day", type: 'Public Holiday' },
  { date: '2027-01-14', title: 'Makar Sankranti / Pongal', type: 'Festival Holiday' },
  { date: '2027-01-26', title: 'Republic Day', type: 'National Holiday' },
  { date: '2027-03-06', title: 'Maha Shivaratri', type: 'Festival Holiday' },
  { date: '2027-03-10', title: 'Eid-ul-Fitr (Ramzan Eid)', type: 'Festival Holiday' },
  { date: '2027-03-22', title: 'Holi', type: 'Festival Holiday' },
  { date: '2027-03-26', title: 'Good Friday', type: 'Public Holiday' },
  { date: '2027-04-14', title: 'Dr. Ambedkar Jayanti / Vaisakhi', type: 'Public Holiday' },
  { date: '2027-04-15', title: 'Ram Navami', type: 'Festival Holiday' },
  { date: '2027-05-17', title: 'Eid-ul-Adha (Bakrid)', type: 'Festival Holiday' },
  { date: '2027-05-20', title: 'Buddha Purnima', type: 'Festival Holiday' },
  { date: '2027-08-15', title: 'Independence Day', type: 'National Holiday' },
  { date: '2027-08-17', title: 'Raksha Bandhan', type: 'Festival Holiday' },
  { date: '2027-08-25', title: 'Janmashtami', type: 'Festival Holiday' },
  { date: '2027-09-04', title: 'Ganesh Chaturthi', type: 'Festival Holiday' },
  { date: '2027-10-02', title: 'Gandhi Jayanti', type: 'National Holiday' },
  { date: '2027-10-09', title: 'Dussehra (Vijayadashami)', type: 'Festival Holiday' },
  { date: '2027-10-29', title: 'Diwali (Deepavali)', type: 'Festival Holiday' },
  { date: '2027-11-14', title: 'Guru Nanak Jayanti', type: 'Festival Holiday' },
  { date: '2027-12-25', title: 'Christmas Day', type: 'Public Holiday' },
].map((h) => ({
  id: h.date,
  ...h,
  applicable_to: 'All Departments',
  status: 'active',
  source: 'google-indian-calendar',
}));

const CACHE_KEY = 'hrams_google_indian_holidays_v1';

function classifyGoogleHoliday(summary = '', description = '') {
  const text = `${summary} ${description}`.toLowerCase();
  if (/republic day|independence day|gandhi jayanti/.test(text)) return 'National Holiday';
  if (/observance|restricted/.test(text)) return 'Restricted Holiday';
  if (/diwali|holi|dussehra|eid|navratri|pongal|sankranti|ganesh|janmashtami|raksha|onam|shivaratri|ram navami|guru nanak|buddha|mahavir|chhath|baisakhi|vaisakhi|bhai dooj|govardhan|muharram|karva/.test(text)) {
    return 'Festival Holiday';
  }
  return 'Public Holiday';
}

/**
 * Fetches Indian Holidays from Google's public Calendar API v3 if enabled,
 * falling back cleanly to the built-in 2025-2027 Indian Holidays & Festivals list.
 */
export async function getGoogleIndianHolidays(forceRefresh = false) {
  if (!forceRefresh) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (cached?.ts && Date.now() - cached.ts < 1000 * 60 * 60 * 24 && Array.isArray(cached.items)) {
        return cached.items;
      }
    } catch {
      // ignore
    }
  }

  const year = new Date().getFullYear();
  const timeMin = `${year - 1}-01-01T00:00:00Z`;
  const timeMax = `${year + 1}-12-31T23:59:59Z`;
  const calId = encodeURIComponent(GOOGLE_INDIAN_CALENDAR_ID);
  const url = `https://www.googleapis.com/calendar/v3/calendars/${calId}/events?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}&timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime&maxResults=250`;

  try {
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const items = (data.items || [])
        .map((ev) => {
          const date = String(ev.start?.date || ev.start?.dateTime || '').slice(0, 10);
          if (!date || !ev.summary) return null;
          return {
            id: date,
            date,
            title: ev.summary.trim(),
            type: classifyGoogleHoliday(ev.summary, ev.description),
            applicable_to: 'All Departments',
            status: 'active',
            source: 'google-indian-calendar',
          };
        })
        .filter(Boolean);

      if (items.length > 0) {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
        } catch {
          // ignore
        }
        return items;
      }
    }
  } catch {
    // Fallback to built-in Indian holidays
  }

  return BUILTIN_INDIAN_HOLIDAYS;
}
