package ru.sut.bonch;

import android.content.Context;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public class ScheduleManager {
    public static final int INITIAL_SCAN_WEEKS = 18;
    public static final int MAX_SCAN_WEEKS = 30;

    private static final Pattern SMALL_TAG_PAT = Pattern.compile(
        "<small[^>]*>(.*?)</small>",
        Pattern.DOTALL | Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ITALIC_TAG_PAT = Pattern.compile(
        "<i[^>]*>(.*?)</i>",
        Pattern.DOTALL | Pattern.CASE_INSENSITIVE
    );
    private static final Pattern SHOWWEEK_PAT = Pattern.compile(
        "showweek\\d*\\s*\\(\\s*(\\d+)\\s*\\)",
        Pattern.CASE_INSENSITIVE
    );

    private static class LessonTypeInfo {
        final String label;
        final String typeKey;
        final boolean isControl;

        LessonTypeInfo(String label, String typeKey, boolean isControl) {
            this.label = label;
            this.typeKey = typeKey;
            this.isControl = isControl;
        }
    }

    private static String extractCleanTypeLine(String rawInner) {
        if (rawInner == null) return "";
        return rawInner.split("(?i)<br\\s*/?>")[0]
            .replaceAll("<[^>]+>", " ")
            .replace("&nbsp;", " ")
            .replaceAll("(?i)(занятие\\s+началось.*|the\\s+lesson\\s+started.*)", "")
            .replaceAll("\\s+", " ")
            .trim();
    }

    private static LessonTypeInfo classifyLessonType(String rawType) {
        String clean = rawType != null ? rawType.replaceAll("\\s+", " ").trim() : "";
        if (clean.isEmpty()) {
            return new LessonTypeInfo("Практика", "practice", false);
        }
        String low = clean.toLowerCase(Locale.ROOT).replace('ё', 'е');
        if (low.contains("консультац") || low.contains("consult")) {
            return new LessonTypeInfo("Консультация", "consult", true);
        }
        if (low.contains("зачет с оценк") || low.contains("дифференцирован")
            || low.contains("differentiated") || low.contains("graded credit")) {
            return new LessonTypeInfo("Зачёт с оценкой", "diff-credit", true);
        }
        if (low.contains("экзамен") || low.matches(".*\\bexam(ination)?\\b.*")) {
            return new LessonTypeInfo("Экзамен", "exam", true);
        }
        if (low.contains("зачет") || low.matches(".*\\bcredit\\b.*")) {
            return new LessonTypeInfo("Зачёт", "credit", true);
        }
        if (low.contains("защит") || low.contains("курсов") || low.contains("аттестац")
            || low.contains("пересдач") || low.contains("комисс") || low.contains("вкр")
            || low.contains("coursework") || low.contains("defense")) {
            return new LessonTypeInfo(clean, "diff-credit", true);
        }
        if (low.contains("лабораторн") || low.contains("laboratory") || low.matches(".*\\blab\\b.*")) {
            return new LessonTypeInfo("Лаба", "lab", false);
        }
        if (low.contains("лекци") || low.contains("lecture")) {
            return new LessonTypeInfo("Лекция", "lecture", false);
        }
        if (low.contains("практич") || low.contains("семинар") || low.contains("practical") || low.contains("seminar")) {
            return new LessonTypeInfo("Практика", "practice", false);
        }
        return new LessonTypeInfo(clean, "practice", false);
    }

    private static LessonTypeInfo detectLessonType(List<String> tds, int subjectCellIdx, String fullRowPlain) {
        if (subjectCellIdx >= 0 && subjectCellIdx < tds.size()) {
            String cellHtml = tds.get(subjectCellIdx);
            Matcher sm = SMALL_TAG_PAT.matcher(cellHtml);
            while (sm.find()) {
                String firstLine = extractCleanTypeLine(sm.group(1));
                if (!firstLine.isEmpty()) {
                    return classifyLessonType(firstLine);
                }
            }
            Matcher im = ITALIC_TAG_PAT.matcher(cellHtml);
            while (im.find()) {
                String firstLine = extractCleanTypeLine(im.group(1));
                if (!firstLine.isEmpty()) {
                    return classifyLessonType(firstLine);
                }
            }
            String withoutBold = cellHtml.replaceAll("(?is)<(b|strong)[^>]*>.*?</\\1>", " ");
            String leftover = extractCleanTypeLine(withoutBold);
            if (!leftover.isEmpty()) {
                return classifyLessonType(leftover);
            }
        }
        return new LessonTypeInfo("Практика", "practice", false);
    }
    private static final String[] RU_DAYS_FULL = {
        "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"
    };
    private static final String[] RU_DAYS_SHORT = {
        "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"
    };

    private static final Map<String, String> PAIR_NUM_TO_TIME = new HashMap<>();
    static {
        PAIR_NUM_TO_TIME.put("1", "09:00-10:35");
        PAIR_NUM_TO_TIME.put("2", "10:45-12:20");
        PAIR_NUM_TO_TIME.put("3", "13:00-14:35");
        PAIR_NUM_TO_TIME.put("4", "14:45-16:20");
        PAIR_NUM_TO_TIME.put("5", "16:30-18:05");
        PAIR_NUM_TO_TIME.put("6", "18:15-19:50");
        PAIR_NUM_TO_TIME.put("7", "20:00-21:35");
    }

    // Точный паттерн корпуса/подкорпуса lk.sut.ru (например "404; Б22/1" -> Б22/1)
    private static final Pattern ROOM_CORPUS_PAT = Pattern.compile(";\\s*([^\\s;]+/(\\d+))");

    public final Set<String> completedWindowsToday = new HashSet<>();
    public final Set<String> waitingTeacherToday = new HashSet<>();
    public final Set<String> markedRaspIdsToday = new HashSet<>();
    public final Set<String> notifiedSkippedToday = new HashSet<>();
    public final Map<String, String> checkInTimeByStart = new HashMap<>();
    public final Map<String, String> checkInByMap = new HashMap<>();
    public final Map<String, Long> plannedDelayTargetMillis = new HashMap<>();
    public final Set<String> todayRealStartTimes = new HashSet<>();
    public volatile boolean lastPollMarkedAny = false;
    public volatile boolean pauseSemesterScan = false;

    private final Random random = new Random();
    private JSONArray semesterDaysArray = new JSONArray();
    private JSONArray smartCatalogArray = new JSONArray();
    private int todayDayIdx = 0;
    private String currentDayStamp = "";

    public void loadCachedFromStorage(AppStorage storage) {
        semesterDaysArray = storage.readJsonArray(AppStorage.FILE_SEMESTER_DAYS);
        smartCatalogArray = storage.readJsonArray(AppStorage.FILE_SMART_CATALOG);
        restoreCheckedTodayFromStorage(storage);
        recalculateTodayIndex(storage);
    }

    private void restoreCheckedTodayFromStorage(AppStorage storage) {
        try {
            String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
            currentDayStamp = todayStr;
            JSONObject store = storage.getCheckedTodayStore(todayStr);
            JSONObject items = store.optJSONObject("items");
            if (items == null) return;
            java.util.Iterator<String> keys = items.keys();
            while (keys.hasNext()) {
                JSONObject rec = items.optJSONObject(keys.next());
                if (rec == null) continue;
                String st = rec.optString("startTime", "").trim();
                String ct = rec.optString("time", "").trim();
                String by = rec.optString("by", "").trim();
                String rid = rec.optString("raspId", "").trim();
                if (!st.isEmpty()) {
                    completedWindowsToday.add(st);
                    waitingTeacherToday.remove(st);
                    if (!ct.isEmpty()) checkInTimeByStart.put(st, ct);
                    if (!by.isEmpty()) checkInByMap.put(st, by);
                }
                if (!rid.isEmpty()) {
                    markedRaspIdsToday.add(rid);
                }
            }
        } catch (Exception ignored) {}
    }

    public boolean needsSemesterScan() {
        return smartCatalogArray.length() == 0 || semesterDaysArray.length() < 12;
    }

    public int getTodayDayIdx() {
        return todayDayIdx;
    }

    public void checkNewDayReset(AppStorage storage) {
        String today = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
        if (!today.equals(currentDayStamp)) {
            currentDayStamp = today;
            completedWindowsToday.clear();
            waitingTeacherToday.clear();
            markedRaspIdsToday.clear();
            notifiedSkippedToday.clear();
            checkInTimeByStart.clear();
            checkInByMap.clear();
            plannedDelayTargetMillis.clear();
            recalculateTodayIndex(storage);
        }
    }

    private boolean isDelayElapsed(AppStorage storage, String startTime, String raspId) {
        String delayMode = storage.getAutoDelayMode();
        if ("instant".equals(delayMode)) return true;

        String key = startTime + "_" + raspId;
        long now = System.currentTimeMillis();
        Long target = plannedDelayTargetMillis.get(key);
        if (target == null) {
            long delayMs;
            if ("2m".equals(delayMode)) {
                delayMs = 120000L;
            } else {
                delayMs = (60 + random.nextInt(181)) * 1000L;
            }

            long baseMillis = now;
            try {
                String[] parts = startTime.replace(".", ":").split(":");
                Calendar startCal = Calendar.getInstance();
                startCal.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parts[0]));
                startCal.set(Calendar.MINUTE, Integer.parseInt(parts[1]));
                startCal.set(Calendar.SECOND, 0);
                startCal.set(Calendar.MILLISECOND, 0);
                long lessonStartMillis = startCal.getTimeInMillis();
                if (now <= lessonStartMillis + 300000L) {
                    baseMillis = Math.max(lessonStartMillis, now - 15000L);
                } else {
                    baseMillis = now;
                    delayMs = Math.min(delayMs, 45000L);
                }
            } catch (Exception ignored) {}

            target = baseMillis + delayMs;
            plannedDelayTargetMillis.put(key, target);

            if (now < target) {
                String targetTimeStr = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date(target));
                storage.addLog("⏳ Задержка отметки (" + delayMode + "): запланировано на " + targetTimeStr);
            }
        }
        return now >= target;
    }

    public synchronized void syncTodayRealStartTimes(AppStorage storage) {
        String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
        synchronized (todayRealStartTimes) {
            todayRealStartTimes.clear();
            if (semesterDaysArray == null || semesterDaysArray.length() == 0) return;

            for (int i = 0; i < semesterDaysArray.length(); i++) {
                JSONObject d = semesterDaysArray.optJSONObject(i);
                if (d != null && todayStr.equals(d.optString("dateStr", ""))) {
                    int dowIdx = d.optInt("dowIdx", -1);
                    JSONArray lessons = d.optJSONArray("lessons");
                    if (lessons != null) {
                        for (int k = 0; k < lessons.length(); k++) {
                            JSONObject les = lessons.optJSONObject(k);
                            if (les == null) continue;
                            String st = les.optString("startTime", "");
                            String rk = les.optString("ruleKey", "");
                            String subj = les.optString("subjectTitle", "");
                            String teach = les.optString("teacher", "");
                            String rm = les.optString("room", "");
                            boolean checked = les.optBoolean("checked", false);
                            boolean waitT = les.optBoolean("waitingTeacher", false);

                            if (hasSlotCompetitor(lessons, k) && !storage.isSubgroupAllowed(dowIdx, st, subj, teach, rm)) {
                                continue;
                            }

                            if (!st.isEmpty() && storage.isRuleAllowed(rk)) {
                                todayRealStartTimes.add(st);
                                if (checked) {
                                    completedWindowsToday.add(st);
                                    waitingTeacherToday.remove(st);
                                    String ct = les.optString("checkTime", "");
                                    if (!ct.isEmpty() && !checkInTimeByStart.containsKey(st)) {
                                        checkInTimeByStart.put(st, ct);
                                    }
                                } else if (waitT) {
                                    waitingTeacherToday.add(st);
                                }
                            }
                        }
                    }
                    break;
                }
            }
        }
    }

    public synchronized void recalculateTodayIndex(AppStorage storage) {
        if (semesterDaysArray == null || semesterDaysArray.length() == 0) {
            todayDayIdx = 0;
            return;
        }
        SimpleDateFormat df = new SimpleDateFormat("dd.MM.yyyy", Locale.US);
        String todayStr = df.format(new Date());
        for (int i = 0; i < semesterDaysArray.length(); i++) {
            JSONObject d = semesterDaysArray.optJSONObject(i);
            if (d != null && todayStr.equals(d.optString("dateStr", ""))) {
                todayDayIdx = i;
                syncTodayRealStartTimes(storage);
                return;
            }
        }
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        Date todayDate = cal.getTime();
        for (int i = 0; i < semesterDaysArray.length(); i++) {
            JSONObject d = semesterDaysArray.optJSONObject(i);
            if (d != null) {
                try {
                    Date dDate = df.parse(d.optString("dateStr", ""));
                    if (dDate != null && !dDate.before(todayDate)) {
                        todayDayIdx = i;
                        syncTodayRealStartTimes(storage);
                        return;
                    }
                } catch (Exception ignored) {}
            }
        }
        syncTodayRealStartTimes(storage);
    }

    public String findNextUnmarkedLessonTime(AppStorage storage) {
        syncTodayRealStartTimes(storage);
        Calendar now = Calendar.getInstance();
        int nowMins = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        String[] sorted;
        synchronized (todayRealStartTimes) {
            if (todayRealStartTimes.isEmpty()) return null;
            sorted = todayRealStartTimes.toArray(new String[0]);
        }
        Arrays.sort(sorted);
        for (String t : sorted) {
            if (completedWindowsToday.contains(t)) continue;
            try {
                String[] p = t.split(":");
                int m = Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]);
                if (m + 95 >= nowMins) return t;
            } catch (Exception ignored) {}
        }
        return null;
    }

    public String findNextLessonAfter(String currentStart, AppStorage storage) {
        syncTodayRealStartTimes(storage);
        String[] sorted;
        synchronized (todayRealStartTimes) {
            sorted = todayRealStartTimes.toArray(new String[0]);
        }
        Arrays.sort(sorted);
        for (String t : sorted) {
            if (t.compareTo(currentStart) > 0 && !completedWindowsToday.contains(t)) return t;
        }
        return null;
    }

    /**
     * Возвращает краткое описание следующей пары на сегодня:
     * "13:00 • Физика (Лекция) • ауд. 404 |1"
     * Если afterStartTime задан — ищет строго после него; иначе — ближайшую незавершённую пару.
     */
    public synchronized String findNextLessonBrief(String afterStartTime, AppStorage storage) {
        if (semesterDaysArray == null || semesterDaysArray.length() == 0) return null;

        String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
        Calendar now = Calendar.getInstance();
        int nowMins = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);

        JSONObject bestLesson = null;
        String bestStart = null;

        for (int i = 0; i < semesterDaysArray.length(); i++) {
            JSONObject d = semesterDaysArray.optJSONObject(i);
            if (d == null || !todayStr.equals(d.optString("dateStr", ""))) continue;

            int dowIdx = d.optInt("dowIdx", -1);
            JSONArray lessons = d.optJSONArray("lessons");
            if (lessons == null) break;

            for (int k = 0; k < lessons.length(); k++) {
                JSONObject les = lessons.optJSONObject(k);
                if (les == null) continue;

                String st = les.optString("startTime", "").trim();
                if (st.isEmpty()) continue;

                String subj = les.optString("subjectTitle", "").trim();
                String teach = les.optString("teacher", "").trim();
                String room = les.optString("room", "").trim();
                if (hasSlotCompetitor(lessons, k) && !storage.isSubgroupAllowed(dowIdx, st, subj, teach, room)) continue;

                boolean alreadyDone = les.optBoolean("checked", false) || completedWindowsToday.contains(st);
                if (alreadyDone) continue;

                if (afterStartTime != null && !afterStartTime.isEmpty()) {
                    if (st.compareTo(afterStartTime) <= 0) continue;
                } else {
                    try {
                        String[] p = st.replace(".", ":").split(":");
                        int startMins = Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]);
                        if (startMins + 95 < nowMins) continue;
                    } catch (Exception ignored) {}
                }

                if (bestStart == null || st.compareTo(bestStart) < 0) {
                    bestStart = st;
                    bestLesson = les;
                }
            }
            break;
        }

        if (bestLesson == null) return null;

        String st = bestLesson.optString("startTime", "");
        String subj = bestLesson.optString("subjectTitle", "Пара");
        String lType = bestLesson.optString("lessonType", "");
        String room = bestLesson.optString("room", "").trim();

        StringBuilder sb = new StringBuilder();
        sb.append(st).append(" • ").append(subj);
        if (!lType.isEmpty()) {
            sb.append(" (").append(lType).append(")");
        }
        if (!room.isEmpty() && !"-".equals(room) && !"—".equals(room)) {
            sb.append(" • ").append(room);
        }
        return sb.toString();
    }

    public String[] getCurrentWindowState(String mode, AppStorage storage) {
        syncTodayRealStartTimes(storage);
        int windowMin = "first_30".equals(mode) ? 30 : 95;
        Set<String> activeTimes;
        synchronized (todayRealStartTimes) {
            activeTimes = new HashSet<>(todayRealStartTimes);
        }
        Calendar now = Calendar.getInstance();
        long nowMillis = now.getTimeInMillis();
        for (String t : activeTimes) {
            try {
                String[] parts = t.replace(".", ":").split(":");
                Calendar start = (Calendar) now.clone();
                start.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parts[0]));
                start.set(Calendar.MINUTE, Integer.parseInt(parts[1]));
                start.set(Calendar.SECOND, 0);
                double diffMin = (nowMillis - start.getTimeInMillis()) / 60000.0;
                if (diffMin >= -10.0 && diffMin <= windowMin) {
                    String st = String.format(Locale.US, "%02d:%02d", Integer.parseInt(parts[0]), Integer.parseInt(parts[1]));
                    String label = diffMin < 0
                        ? ("Пара в " + st + " (до начала " + Math.abs((int) diffMin) + " мин)")
                        : ("Пара " + st + " (идет " + (int) diffMin + " мин)");
                    return new String[]{st, label};
                }
            } catch (Exception ignored) {}
        }
        if ("always".equals(mode)) {
            return new String[]{
                "always_" + new SimpleDateFormat("HH", Locale.US).format(new Date()),
                "Постоянный режим"
            };
        }
        return null;
    }

    public void checkAndNotifySkippedLessonsToday(Context ctx, AppStorage storage) {
        if (!storage.isNotifySkippedEnabled()) return;
        if (semesterDaysArray == null || semesterDaysArray.length() == 0) return;

        String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
        Calendar now = Calendar.getInstance();
        long nowMillis = now.getTimeInMillis();

        for (int i = 0; i < semesterDaysArray.length(); i++) {
            JSONObject d = semesterDaysArray.optJSONObject(i);
            if (d == null || !todayStr.equals(d.optString("dateStr", ""))) continue;

            int dowIdx = d.optInt("dowIdx", -1);
            JSONArray lessons = d.optJSONArray("lessons");
            if (lessons == null) break;

            for (int k = 0; k < lessons.length(); k++) {
                JSONObject les = lessons.optJSONObject(k);
                if (les == null) continue;
                String st = les.optString("startTime", "");
                String rk = les.optString("ruleKey", "");
                String subj = les.optString("subjectTitle", "Пара");
                String lType = les.optString("lessonType", "Занятие");
                String teacher = les.optString("teacher", "");
                String room = les.optString("room", "");

                if (hasSlotCompetitor(lessons, k) && !storage.isSubgroupAllowed(dowIdx, st, subj, teacher, room)) continue;

                if (!st.isEmpty() && !storage.isRuleAllowed(rk)) {
                    String uniqueKey = todayStr + "_" + st + "_" + rk;
                    if (notifiedSkippedToday.contains(uniqueKey)) continue;

                    try {
                        String[] parts = st.replace(".", ":").split(":");
                        Calendar start = (Calendar) now.clone();
                        start.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parts[0]));
                        start.set(Calendar.MINUTE, Integer.parseInt(parts[1]));
                        start.set(Calendar.SECOND, 0);
                        double diffMin = (nowMillis - start.getTimeInMillis()) / 60000.0;

                        if (diffMin >= -10.0 && diffMin <= 45.0) {
                            notifiedSkippedToday.add(uniqueKey);
                            String title = "🔔 Пара без автоотметки (" + st + ")";
                            String msg = subj + " • " + lType + (teacher.isEmpty() ? "" : " (" + teacher + ")")
                                + " — автоотметка выключена.";
                            storage.addLog(title + ": " + msg);
                            NotificationHelper.sendAlert(ctx, title, msg);
                        }
                    } catch (Exception ignored) {}
                }
            }
            break;
        }
    }

    /**
     * Форматирует аудиторию из lk.sut.ru:
     * "702; Б22/1" -> "702 |1"
     * "Спортивный комплекс; Б22/1" -> "Спортивный комплекс"
     */
    public static String formatRoomClean(String rawRoom) {
        if (rawRoom == null) return "";
        String s = rawRoom
            .replace("&nbsp;", " ")
            .replaceAll("\\s+", " ")
            .trim();
        if (s.isEmpty() || "-".equals(s) || "—".equals(s)) return "";

        // Для физкультуры оставляем только название спортивного комплекса
        if (s.toLowerCase(Locale.ROOT).contains("спорт")) {
            String sportPart = s.split("[;·]")[0].trim();
            return sportPart.isEmpty() ? "Спорткомплекс" : sportPart;
        }

        // Приводим "пр. Большевиков, 22/1" -> "Б22/1"
        s = s.replaceAll("(?i)пр\\.?\\s*Большевиков[,\\s]*22\\s*/\\s*(\\d+)", "Б22/$1");
        s = s.replaceAll("(?i)пр\\.?\\s*Большевиков[,\\s]*22\\b", "Б22");

        // Паттерн "702; Б22/1" или "702 Б22/1" -> "702 |1"
        Matcher cm = Pattern.compile("(?:;|\\s+)[^\\s;]+/(\\d+)\\b").matcher(s);
        if (cm.find()) {
            String corpusNum = cm.group(1).trim();
            String roomPart = s.substring(0, cm.start()).replaceAll("^[;,·\\s]+|[;,·\\s]+$", "").trim();
            if (!roomPart.isEmpty()) {
                return roomPart + " |" + corpusNum;
            }
            return "|" + corpusNum;
        }

        s = s.replaceAll("\\s*;\\s*", " ");
        s = s.replaceAll("^[;,·\\s]+|[;,·\\s]+$", "");
        return s.trim();
    }

    private static String mergeRooms(String r1, String r2) {
        String a = r1 != null ? r1.trim() : "";
        String b = r2 != null ? r2.trim() : "";
        if (a.isEmpty()) return b;
        if (b.isEmpty() || a.equalsIgnoreCase(b)) return a;

        int pipeA = a.lastIndexOf('|');
        int pipeB = b.lastIndexOf('|');
        if (pipeA > 0 && pipeB > 0) {
            String corpA = a.substring(pipeA).trim();
            String corpB = b.substring(pipeB).trim();
            if (corpA.equalsIgnoreCase(corpB)) {
                String numA = a.substring(0, pipeA).trim();
                String numB = b.substring(0, pipeB).trim();
                List<String> nums = new ArrayList<>();
                for (String p : numA.split("/")) {
                    String t = p.trim();
                    if (!t.isEmpty() && !nums.contains(t)) nums.add(t);
                }
                for (String p : numB.split("/")) {
                    String t = p.trim();
                    if (!t.isEmpty() && !nums.contains(t)) nums.add(t);
                }
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < nums.size(); i++) {
                    if (i > 0) sb.append("/");
                    sb.append(nums.get(i));
                }
                return sb.toString() + " " + corpA;
            }
        }

        if (!a.contains(b)) return a + " / " + b;
        return a;
    }

    private static List<JSONObject> mergeDuplicateLessons(List<JSONObject> rawLessons) {
        if (rawLessons == null || rawLessons.size() <= 1) return rawLessons;
        Map<String, JSONObject> merged = new LinkedHashMap<>();
        for (JSONObject les : rawLessons) {
            if (les == null) continue;
            String key = les.optString("startTime", "")
                + "||" + les.optString("subjectTitle", "").trim().toLowerCase(Locale.ROOT)
                + "||" + les.optString("lessonType", "").trim().toLowerCase(Locale.ROOT)
                + "||" + les.optString("teacher", "").trim().toLowerCase(Locale.ROOT);
            JSONObject existing = merged.get(key);
            if (existing == null) {
                merged.put(key, les);
            } else {
                try {
                    String newRoom = mergeRooms(existing.optString("room", ""), les.optString("room", ""));
                    existing.put("room", newRoom);

                    String t1 = existing.optString("teacher", "").trim();
                    String t2 = les.optString("teacher", "").trim();
                    if (!t2.isEmpty() && !t1.contains(t2)) {
                        existing.put("teacher", t1.isEmpty() ? t2 : (t1 + ", " + t2));
                    }

                    boolean checked = existing.optBoolean("checked", false) || les.optBoolean("checked", false);
                    boolean waitT = (existing.optBoolean("waitingTeacher", false) || les.optBoolean("waitingTeacher", false)) && !checked;
                    existing.put("checked", checked);
                    existing.put("waitingTeacher", waitT);

                    if (existing.optString("raspId", "").isEmpty() && !les.optString("raspId", "").isEmpty()) {
                        existing.put("raspId", les.optString("raspId", ""));
                        existing.put("weekId", les.optString("weekId", ""));
                    }
                    if (existing.optString("checkTime", "").isEmpty() && !les.optString("checkTime", "").isEmpty()) {
                        existing.put("checkTime", les.optString("checkTime", ""));
                    }
                } catch (Exception ignored) {}
            }
        }
        return new ArrayList<>(merged.values());
    }

    private static String normalizeDateStr(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        String[] p = raw.trim().split("\\.");
        if (p.length != 3) return null;
        try {
            int dd = Integer.parseInt(p[0]);
            int mm = Integer.parseInt(p[1]);
            int yy = Integer.parseInt(p[2]);
            if (yy < 100) yy += 2000;
            return String.format(Locale.US, "%02d.%02d.%04d", dd, mm, yy);
        } catch (Exception e) {
            return null;
        }
    }

    private static int dayNameToDowIdx(String dayName) {
        if (dayName == null) return -1;
        String low = dayName.toLowerCase(Locale.ROOT);
        if (low.contains("понедельник") || low.contains("monday")) return 0;
        if (low.contains("вторник") || low.contains("tuesday")) return 1;
        if (low.contains("среда") || low.contains("wednesday")) return 2;
        if (low.contains("четверг") || low.contains("thursday")) return 3;
        if (low.contains("пятница") || low.contains("friday")) return 4;
        if (low.contains("суббота") || low.contains("saturday")) return 5;
        if (low.contains("воскресенье") || low.contains("sunday")) return 6;
        return -1;
    }

    private static String inferDateForCurrentWeekDow(int dowIdx) {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        int dow = cal.get(Calendar.DAY_OF_WEEK);
        int diffToMon = (dow == Calendar.SUNDAY) ? -6 : (Calendar.MONDAY - dow);
        cal.add(Calendar.DAY_OF_MONTH, diffToMon + Math.max(0, dowIdx));
        return new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(cal.getTime());
    }

    public static class ParsedRowDetails {
        public String subject = "Предмет";
        public String normType = "Практика";
        public String typeKey = "practice";
        public boolean isControl = false;
        public String teacher = "";
        public String room = "";
        public String ruleKey = "";
    }

    private static String cleanCellPlain(String cellHtml) {
        return cellHtml
            .replaceAll("(?i)<br\\s*/?>", " | ")
            .replaceAll("<[^>]+>", " ")
            .replace("&nbsp;", " ")
            .replaceAll("(?i)(занятие\\s+началось.*|ждем\\s+начала.*|ждём\\s+начала.*|кнопка\\s+появится.*|начать\\s+занятие.*|обновить.*|вы\\s+присутствуете.*|отметиться.*)", "")
            .replaceAll("\\s+", " ")
            .trim();
    }

    public List<ParsedRowDetails> extractStructuredLessonsFromRow(String trInner, String timeRange) {
        ParsedRowDetails base = new ParsedRowDetails();
        List<String> tds = new ArrayList<>();
        Pattern tdPat = Pattern.compile("<td[^>]*>(.*?)</td>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
        Matcher tdMat = tdPat.matcher(trInner);
        while (tdMat.find()) {
            tds.add(tdMat.group(1));
        }

        Pattern boldPat = Pattern.compile("<(b|strong)[^>]*>(.*?)</\\1>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
        Pattern fioShortPat = Pattern.compile("([А-ЯЁ][а-яё\\-]+\\s+[А-ЯЁ]\\.\\s*[А-ЯЁ](?:\\.?-[А-ЯЁ])?\\.)");
        Pattern fioFullPat = Pattern.compile("([А-ЯЁ][а-яё\\-]{2,}\\s+[А-ЯЁ][а-яё]{2,}\\s+[А-ЯЁ][а-яё]{2,}(?:вич|вна|ична))");
        Pattern roomHintPat = Pattern.compile("(?i)(?:;\\s*[^\\s;]+/\\d+|[БбBb]22|\\b\\d{2,4}[а-яa-z]?\\b\\s*(?:;|/)|ауд\\.|каб\\.|дистанционно|спорт|зал)");

        List<String> boldSubjects = new ArrayList<>();
        int subjectCellIdx = -1;
        for (int i = 0; i < tds.size(); i++) {
            String cellHtml = tds.get(i);
            Matcher bm = boldPat.matcher(cellHtml);
            while (bm.find()) {
                String bText = bm.group(2).replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", " ").trim();
                if (bText.length() > 2 && !bText.matches("^[0-9:–\\-\\s()]+$")) {
                    boldSubjects.add(bText);
                    if (subjectCellIdx == -1) {
                        base.subject = bText;
                        subjectCellIdx = i;
                    }
                }
            }
        }

        String fullRowPlain = trInner.replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", " ").trim();
        LessonTypeInfo typeInfo = detectLessonType(tds, subjectCellIdx, fullRowPlain);
        base.normType = typeInfo.label;
        base.typeKey = typeInfo.typeKey;
        base.isControl = typeInfo.isControl;

        if ("Предмет".equals(base.subject)) {
            for (int i = 0; i < tds.size(); i++) {
                String cp = tds.get(i).replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", " ").trim();
                if (cp.contains(timeRange) || cp.matches("^\\d+$")) continue;
                if (cp.length() > 4) {
                    String cleaned = cp
                        .replace(timeRange, "")
                        .replaceAll("(?i)(Лабораторная работа|Практические занятия|Лекция|Зачет|Экзамен|Консультация).*", "")
                        .replaceAll("(?i)(занятие\\s+началось.*|ждем\\s+начала.*|ждём\\s+начала.*)", "")
                        .replaceFirst("^\\s*\\d+\\s*\\(\\s*\\)\\s*", "")
                        .trim();
                    if (!cleaned.isEmpty()) {
                        base.subject = cleaned;
                        subjectCellIdx = i;
                        break;
                    }
                }
            }
        }

        List<String> foundTeachers = new ArrayList<>();
        List<String> foundRooms = new ArrayList<>();

        // 1. Приоритетно извлекаем аудиторию из 4-го <td> (индекс 3), как в raspisanie.php ("404; Б22/1")
        int roomCellIdx = -1;
        if (tds.size() >= 4 && subjectCellIdx != 3) {
            String fourthPlain = cleanCellPlain(tds.get(3));
            if (!fourthPlain.isEmpty()
                && !fourthPlain.equals(timeRange)
                && !fourthPlain.matches("^\\d+\\s+[0-9]{1,2}[:.][0-9]{2}.*")
                && !fioShortPat.matcher(fourthPlain).find()
                && !fioFullPat.matcher(fourthPlain).find()) {
                for (String rp : fourthPlain.split("\\|")) {
                    String cr = formatRoomClean(rp);
                    if (!cr.isEmpty() && !foundRooms.contains(cr)) {
                        foundRooms.add(cr);
                        roomCellIdx = 3;
                    }
                }
            }
        }

        // 2. Разбираем остальные ячейки (преподаватели + резервный поиск аудитории)
        for (int i = 0; i < tds.size(); i++) {
            if (i == subjectCellIdx || i == roomCellIdx) continue;
            String cellPlain = cleanCellPlain(tds.get(i));

            if (cellPlain.isEmpty() || cellPlain.equals(timeRange) || cellPlain.matches("^\\d+\\s*\\(?\\s*\\)?$")) {
                continue;
            }
            if (cellPlain.matches("^\\d+\\s+[0-9]{1,2}[:.][0-9]{2}.*")) {
                continue;
            }

            Matcher ms = fioShortPat.matcher(cellPlain);
            boolean matchedAnyFio = false;
            while (ms.find()) {
                String t = ms.group(1).trim();
                if (!foundTeachers.contains(t)) foundTeachers.add(t);
                matchedAnyFio = true;
            }
            if (!matchedAnyFio) {
                Matcher mf = fioFullPat.matcher(cellPlain);
                while (mf.find()) {
                    String t = mf.group(1).trim();
                    if (!foundTeachers.contains(t)) foundTeachers.add(t);
                    matchedAnyFio = true;
                }
            }
            if (matchedAnyFio) continue;

            if (foundRooms.isEmpty() && (roomHintPat.matcher(cellPlain).find() || ROOM_CORPUS_PAT.matcher(cellPlain).find())) {
                for (String rp : cellPlain.split("\\|")) {
                    String cr = formatRoomClean(rp);
                    if (!cr.isEmpty() && !foundRooms.contains(cr)) {
                        foundRooms.add(cr);
                    }
                }
                continue;
            }

            if (foundTeachers.isEmpty() && subjectCellIdx != -1 && i > subjectCellIdx && cellPlain.matches(".*[А-Яа-яЁё]{3,}.*")) {
                if (!cellPlain.toLowerCase(Locale.ROOT).contains("б22") && !ROOM_CORPUS_PAT.matcher(cellPlain).find()) {
                    foundTeachers.add(cellPlain);
                }
            }
        }

        if (foundTeachers.isEmpty()) {
            Matcher ms = fioShortPat.matcher(fullRowPlain);
            while (ms.find()) {
                String t = ms.group(1).trim();
                if (!foundTeachers.contains(t)) foundTeachers.add(t);
            }
            if (foundTeachers.isEmpty()) {
                Matcher mf = fioFullPat.matcher(fullRowPlain);
                while (mf.find()) {
                    String t = mf.group(1).trim();
                    if (!foundTeachers.contains(t)) foundTeachers.add(t);
                }
            }
        }

        if (foundRooms.isEmpty()) {
            Pattern inlineRoomPat = Pattern.compile("(\\d{2,4}[а-яa-z]?\\s*;\\s*[^\\s;]+/\\d+)");
            Matcher rm = inlineRoomPat.matcher(fullRowPlain);
            while (rm.find()) {
                String cr = formatRoomClean(rm.group(1));
                if (!cr.isEmpty() && !foundRooms.contains(cr)) foundRooms.add(cr);
            }
        }

        for (String ft : foundTeachers) {
            if (base.subject.contains(ft)) {
                base.subject = base.subject.replace(ft, "").trim();
            }
        }

        List<ParsedRowDetails> resultList = new ArrayList<>();
        int countVariants = Math.max(1, Math.max(foundTeachers.size(), boldSubjects.size()));
        if (countVariants > 1 && (foundTeachers.size() > 1 || foundRooms.size() > 1 || boldSubjects.size() > 1)) {
            for (int v = 0; v < countVariants; v++) {
                ParsedRowDetails item = new ParsedRowDetails();
                item.subject = v < boldSubjects.size() ? boldSubjects.get(v) : base.subject;
                item.normType = base.normType;
                item.typeKey = base.typeKey;
                item.isControl = base.isControl;
                item.teacher = v < foundTeachers.size() ? foundTeachers.get(v) : (foundTeachers.isEmpty() ? "" : foundTeachers.get(0));
                item.room = v < foundRooms.size() ? foundRooms.get(v) : (foundRooms.isEmpty() ? "" : foundRooms.get(0));
                item.ruleKey = item.subject + "||" + item.normType;
                resultList.add(item);
            }
        } else {
            base.teacher = foundTeachers.isEmpty() ? "" : foundTeachers.get(0);
            base.room = foundRooms.isEmpty() ? "" : foundRooms.get(0);
            base.ruleKey = base.subject + "||" + base.normType;
            resultList.add(base);
        }
        return resultList;
    }
    private boolean hasSlotCompetitor(JSONArray lessons, int idx) {
        if (lessons == null || lessons.length() <= 1) return false;
        JSONObject cur = lessons.optJSONObject(idx);
        if (cur == null) return false;
        String st = cur.optString("startTime", "").trim();
        if (st.isEmpty()) return false;
        for (int i = 0; i < lessons.length(); i++) {
            if (i == idx) continue;
            JSONObject other = lessons.optJSONObject(i);
            if (other != null && st.equals(other.optString("startTime", "").trim())) {
                return true;
            }
        }
        return false;
    }
    private int calcDowIdxFromDate(Date d) {
        if (d == null) return 0;
        Calendar c = Calendar.getInstance();
        c.setTime(d);
        int dow = c.get(Calendar.DAY_OF_WEEK);
        return (dow == Calendar.SUNDAY) ? 6 : (dow - Calendar.MONDAY);
    }

    private static String extractEndTime(String timeRange, String startTime) {
        if (timeRange != null) {
            Matcher m = Pattern.compile("[-–—]\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)").matcher(timeRange);
            if (m.find()) {
                return String.format(Locale.US, "%02d:%02d", Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)));
            }
        }
        try {
            String[] p = startTime.split(":");
            int totalMins = Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]) + 95;
            return String.format(Locale.US, "%02d:%02d", (totalMins / 60) % 24, totalMins % 60);
        } catch (Exception e) {
            return "";
        }
    }

    private String fetchScheduleHtmlWithFallback(SutApiClient api, AppStorage storage, String login, String password, String weekParam) throws Exception {
        String url = (weekParam == null || weekParam.isEmpty())
            ? SutApiClient.SCHEDULE_URL
            : (SutApiClient.SCHEDULE_URL + "?" + weekParam);
        String body = (weekParam == null) ? "" : weekParam;

        String html = api.httpRequest("POST", url, body);
        if (!isValidScheduleHtml(html)) {
            String getHtml = api.httpRequest("GET", url, null);
            if (isValidScheduleHtml(getHtml)) {
                return getHtml;
            }
            storage.addLog("Сессия lk.sut.ru не отвечает или истекла — переподключение...");
            api.invalidateSession();
            if (api.authenticate(login, password, storage)) {
                html = api.httpRequest("POST", url, body);
                if (!isValidScheduleHtml(html)) {
                    html = api.httpRequest("GET", url, null);
                }
            } else {
                storage.addLog("Не удалось переподключиться к lk.sut.ru: " + api.getLastAuthError());
            }
        }
        return html != null ? html : "";
    }

    private boolean isValidScheduleHtml(String html) {
        if (html == null || html.trim().length() < 50) return false;
        String low = html.toLowerCase(Locale.ROOT);
        if (low.contains("autentification") || low.contains("name=\"parole\"")) return false;
        return low.contains("<table") || low.contains("<tr");
    }

    public synchronized boolean manualCheckIn(
        Context ctx,
        SutApiClient api,
        AppStorage storage,
        String login,
        String password,
        String raspId,
        String weekId,
        String startTime,
        String subjectTitle
    ) {
        if (!api.isAuthenticated() && !api.authenticate(login, password, storage)) {
            storage.addLog("Ручная отметка: ошибка входа в ЛК");
            return false;
        }

        try {
            if (raspId != null && !raspId.isEmpty() && weekId != null && !weekId.isEmpty()) {
                if (api.sendAndVerifyOpenZan(raspId, weekId)) {
                    String nowStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                    markedRaspIdsToday.add(raspId);
                    if (startTime != null && !startTime.isEmpty()) {
                        completedWindowsToday.add(startTime);
                        waitingTeacherToday.remove(startTime);
                        checkInTimeByStart.put(startTime, nowStr);
                        checkInByMap.put(startTime, "manual");
                    }
                    String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
                    storage.markCheckedToday(todayStr, startTime, subjectTitle, nowStr, "manual", raspId);
                    markLessonCheckedInCache(storage, startTime, subjectTitle, nowStr, "manual");
                    syncTodayRealStartTimes(storage);
                    storage.addLog("✅ Ручная отметка выполнена: " + subjectTitle + " (" + nowStr + ")");
                    return true;
                }
            }

            String html = fetchScheduleHtmlWithFallback(api, storage, login, password, null);
            Pattern trPat = Pattern.compile("<tr[^>]*>(.*?)</tr>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
            Pattern zanPat = Pattern.compile("open_zan\\s*\\(\\s*['\"]?(\\d+)['\"]?\\s*,\\s*['\"]?(\\d+)['\"]?\\s*\\)");
            Matcher trMat = trPat.matcher(html);
            while (trMat.find()) {
                String trInner = trMat.group(1);
                Matcher zm = zanPat.matcher(trInner);
                if (!zm.find()) continue;

                String rowPlain = trInner.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
                boolean matches = (startTime != null && !startTime.isEmpty() && rowPlain.contains(startTime))
                    || (subjectTitle != null && !subjectTitle.isEmpty() && rowPlain.toLowerCase(Locale.ROOT).contains(subjectTitle.toLowerCase(Locale.ROOT)));

                if (matches) {
                    String foundRasp = zm.group(1);
                    String foundWeek = zm.group(2);
                    if (api.sendAndVerifyOpenZan(foundRasp, foundWeek)) {
                        String nowStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                        markedRaspIdsToday.add(foundRasp);
                        if (startTime != null && !startTime.isEmpty()) {
                            completedWindowsToday.add(startTime);
                            waitingTeacherToday.remove(startTime);
                            checkInTimeByStart.put(startTime, nowStr);
                            checkInByMap.put(startTime, "manual");
                        }
                        String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
                        storage.markCheckedToday(todayStr, startTime, subjectTitle, nowStr, "manual", foundRasp);
                        markLessonCheckedInCache(storage, startTime, subjectTitle, nowStr, "manual");
                        syncTodayRealStartTimes(storage);
                        storage.addLog("✅ Ручная отметка выполнена: " + subjectTitle + " (" + nowStr + ")");
                        return true;
                    }
                }
            }

            storage.addLog("Кнопка «Отметиться» для «" + subjectTitle + "» пока не открыта в ЛК.");
            return false;
        } catch (Exception e) {
            storage.addLog("Ошибка ручной отметки: " + e.getMessage());
            return false;
        }
    }

    private void markLessonCheckedInCache(AppStorage storage, String startTime, String subjectTitle, String timeStr, String checkedBy) {
        try {
            String todayStr = new SimpleDateFormat("dd.MM.yyyy", Locale.US).format(new Date());
            for (int i = 0; i < semesterDaysArray.length(); i++) {
                JSONObject d = semesterDaysArray.optJSONObject(i);
                if (d == null || !todayStr.equals(d.optString("dateStr", ""))) continue;
                JSONArray lessons = d.optJSONArray("lessons");
                if (lessons == null) break;
                for (int k = 0; k < lessons.length(); k++) {
                    JSONObject les = lessons.optJSONObject(k);
                    if (les == null) continue;
                    if ((startTime != null && startTime.equals(les.optString("startTime", "")))
                        && (subjectTitle == null || subjectTitle.isEmpty() || subjectTitle.equals(les.optString("subjectTitle", "")))) {
                        les.put("checked", true);
                        les.put("waitingTeacher", false);
                        les.put("checkTime", timeStr);
                        les.put("checkedBy", checkedBy);
                    }
                }
                break;
            }
            storage.writeText(AppStorage.FILE_SEMESTER_DAYS, semesterDaysArray.toString());
        } catch (Exception ignored) {}
    }

    public synchronized void pollCurrentWeekAndCheckIn(
        Context ctx,
        SutApiClient api,
        AppStorage storage,
        String login,
        String password,
        String currentWindowStart
    ) {
        lastPollMarkedAny = false;
        if (!api.isAuthenticated() && !api.authenticate(login, password, storage)) {
            return;
        }
        try {
            String html = fetchScheduleHtmlWithFallback(api, storage, login, password, null);
            if (!isValidScheduleHtml(html)) {
                storage.addLog("Расписание не получено (пустой ответ от ЛК).");
                return;
            }

            Pattern trPattern = Pattern.compile("<tr([^>]*)>(.*?)</tr>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
            Pattern dayNamePattern = Pattern.compile("(Понедельник|Вторник|Среда|Четверг|Пятница|Суббота|Воскресенье|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)", Pattern.CASE_INSENSITIVE);
            Pattern dateValPattern = Pattern.compile("(\\d{1,2}\\.\\d{2}\\.\\d{2,4})");
            Pattern timePattern = Pattern.compile("([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*[-–—]\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)");
            Pattern pairNumPattern = Pattern.compile("^\\s*([1-7])\\s*(?:пара|\\(\\s*\\))", Pattern.CASE_INSENSITIVE);
            Pattern zanPattern = Pattern.compile("open_zan\\s*\\(\\s*['\"]?(\\d+)['\"]?\\s*,\\s*['\"]?(\\d+)['\"]?\\s*\\)");
            Pattern updateZanPattern = Pattern.compile("update_zan\\s*\\(\\s*['\"]?(\\d+)['\"]?\\s*\\)", Pattern.CASE_INSENSITIVE);
            Pattern startedPattern = Pattern.compile("занятие\\s+началось\\s*(\\d{1,2}[:.]\\d{2})", Pattern.CASE_INSENSITIVE);
            Pattern waitBtnPattern = Pattern.compile("Кнопка\\s+появится\\s+в\\s*(\\d{1,2}[:.]\\d{2})", Pattern.CASE_INSENSITIVE);
            Pattern boldCheckPat = Pattern.compile("<(b|strong)[^>]*>.*[А-Яа-яЁёA-Za-z]{3,}.*</\\1>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);

            Matcher trMatcher = trPattern.matcher(html);
            SimpleDateFormat df = new SimpleDateFormat("dd.MM.yyyy", Locale.US);
            SimpleDateFormat shortDateFmt = new SimpleDateFormat("dd.MM", Locale.US);
            String todayStr = df.format(new Date());

            Map<String, List<JSONObject>> weekLessonsByDate = new LinkedHashMap<>();
            Date anyDateInWeek = null;
            String curDateStr = null;
            int curDowIdx = 0;
            String lastTimeRange = "";
            String lastStartTime = "";
            List<String> newlyChecked = new ArrayList<>();
            int totalParsedLessons = 0;

            boolean daemonEnabled = storage.isDaemonEnabled();

            while (trMatcher.find()) {
                String trAttrs = trMatcher.group(1);
                String trInner = trMatcher.group(2);
                String fullTrHtml = "<tr" + trAttrs + ">" + trInner + "</tr>";

                String rowText = trInner.replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", " ").trim();
                if (rowText.isEmpty()) continue;

                Matcher tm = timePattern.matcher(rowText);
                Matcher dm = dayNamePattern.matcher(rowText);
                Matcher dateM = dateValPattern.matcher(rowText);

                boolean hasTime = tm.find();
                boolean hasDayName = dm.find();
                boolean hasDate = dateM.find();

                if (hasDayName && !hasTime && rowText.length() < 160) {
                    String normDate = hasDate ? normalizeDateStr(dateM.group(1)) : null;
                    int dIdx = dayNameToDowIdx(dm.group(1));
                    if (normDate == null && dIdx >= 0) {
                        normDate = inferDateForCurrentWeekDow(dIdx);
                    }
                    if (normDate != null) {
                        curDateStr = normDate;
                        lastTimeRange = "";
                        lastStartTime = "";
                        if (!weekLessonsByDate.containsKey(curDateStr)) {
                            weekLessonsByDate.put(curDateStr, new ArrayList<JSONObject>());
                        }
                        try {
                            Date parsedD = df.parse(curDateStr);
                            curDowIdx = calcDowIdxFromDate(parsedD);
                            if (anyDateInWeek == null) anyDateInWeek = parsedD;
                        } catch (Exception ignored) {}
                    }
                    continue;
                }

                if (hasDayName && hasDate && hasTime) {
                    String normDate = normalizeDateStr(dateM.group(1));
                    if (normDate != null) {
                        curDateStr = normDate;
                        if (!weekLessonsByDate.containsKey(curDateStr)) {
                            weekLessonsByDate.put(curDateStr, new ArrayList<JSONObject>());
                        }
                        try {
                            Date parsedD = df.parse(curDateStr);
                            curDowIdx = calcDowIdxFromDate(parsedD);
                            if (anyDateInWeek == null) anyDateInWeek = parsedD;
                        } catch (Exception ignored) {}
                    }
                }

                String timeRange = null;
                String startTime = null;

                if (hasTime) {
                    timeRange = tm.group(0);
                    int startH = Integer.parseInt(tm.group(1));
                    int startM = Integer.parseInt(tm.group(2));
                    startTime = String.format(Locale.US, "%02d:%02d", startH, startM);
                    lastTimeRange = timeRange;
                    lastStartTime = startTime;
                } else {
                    Matcher pm = pairNumPattern.matcher(rowText);
                    if (pm.find() && PAIR_NUM_TO_TIME.containsKey(pm.group(1))) {
                        timeRange = PAIR_NUM_TO_TIME.get(pm.group(1));
                        startTime = timeRange.substring(0, 5);
                        lastTimeRange = timeRange;
                        lastStartTime = startTime;
                    } else if (curDateStr != null && !lastStartTime.isEmpty() && boldCheckPat.matcher(trInner).find()) {
                        timeRange = lastTimeRange;
                        startTime = lastStartTime;
                    } else {
                        continue;
                    }
                }

                if (curDateStr == null) {
                    curDateStr = todayStr;
                    curDowIdx = calcDowIdxFromDate(new Date());
                    if (!weekLessonsByDate.containsKey(curDateStr)) {
                        weekLessonsByDate.put(curDateStr, new ArrayList<JSONObject>());
                    }
                    if (anyDateInWeek == null) anyDateInWeek = new Date();
                }

                String endTime = extractEndTime(timeRange, startTime);
                List<ParsedRowDetails> variants = extractStructuredLessonsFromRow(trInner, timeRange);

                Matcher zm = zanPattern.matcher(fullTrHtml);
                String raspId = zm.find() ? zm.group(1) : null;
                String weekId = (raspId != null) ? zm.group(2) : null;
                boolean hasUpdateZan = updateZanPattern.matcher(fullTrHtml).find();

                Matcher sm = startedPattern.matcher(rowText);
                String startedAt = sm.find() ? sm.group(1) : null;
                Matcher wm = waitBtnPattern.matcher(rowText);
                String btnAppearTime = wm.find() ? wm.group(1) : null;

                String lowerRow = rowText.toLowerCase(Locale.ROOT);
                boolean alreadyInHtml = (!lowerRow.contains("не присутств") && (lowerRow.contains("вы присутствуете") || lowerRow.contains("присутствует")))
                                     || (!lowerRow.contains("не отмечен") && lowerRow.contains("отмечен"));
                boolean waitingForTeacher = !alreadyInHtml && raspId == null && (
                    lowerRow.contains("ждем начала")
                    || lowerRow.contains("ждём начала")
                    || lowerRow.contains("ожидайте начала")
                    || lowerRow.contains("преподаватель не начал")
                    || lowerRow.contains("занятие не начато")
                    || lowerRow.contains("занятие не началось")
                    || (hasUpdateZan && btnAppearTime == null)
                );

                for (ParsedRowDetails structured : variants) {
                    if ("Предмет".equals(structured.subject)) continue;

                    JSONObject persistedRec = todayStr.equals(curDateStr)
                        ? storage.findCheckedTodayRecord(todayStr, startTime, structured.subject)
                        : null;
                    boolean hasTimeAppeared = (startedAt != null && raspId == null && !hasUpdateZan && !waitingForTeacher && !todayStr.equals(curDateStr));
                    boolean isLessonDone = alreadyInHtml
                                        || hasTimeAppeared
                                        || persistedRec != null
                                        || (raspId != null && markedRaspIdsToday.contains(raspId));

                    String displayCheckTime = persistedRec != null ? persistedRec.optString("time", "") : "";
                    if (displayCheckTime.isEmpty() && todayStr.equals(curDateStr) && checkInTimeByStart.containsKey(startTime)) {
                        displayCheckTime = checkInTimeByStart.get(startTime);
                    }
                    if ((displayCheckTime == null || displayCheckTime.isEmpty()) && startedAt != null) {
                        displayCheckTime = startedAt;
                    }
                    if (isLessonDone && (displayCheckTime == null || displayCheckTime.isEmpty())) {
                        displayCheckTime = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                    }

                    String checkedByVal = persistedRec != null ? persistedRec.optString("by", "") : "";
                    if (checkedByVal.isEmpty() && todayStr.equals(curDateStr) && checkInByMap.containsKey(startTime)) {
                        checkedByVal = checkInByMap.get(startTime);
                    }
                    if (checkedByVal.isEmpty() && isLessonDone) {
                        checkedByVal = "auto";
                    }

                    JSONObject item = new JSONObject();
                    item.put("time", timeRange);
                    item.put("startTime", startTime);
                    item.put("endTime", endTime);
                    item.put("subjectTitle", structured.subject);
                    item.put("lessonType", structured.normType);
                    item.put("typeKey", structured.typeKey);
                    item.put("isControl", structured.isControl);
                    item.put("teacher", structured.teacher);
                    item.put("room", structured.room);
                    item.put("ruleKey", structured.ruleKey);
                    item.put("raspId", raspId != null ? raspId : "");
                    item.put("weekId", weekId != null ? weekId : "");
                    item.put("checked", isLessonDone);
                    item.put("checkedBy", checkedByVal);
                    item.put("waitingTeacher", waitingForTeacher && !isLessonDone);
                    item.put("checkTime", displayCheckTime != null ? displayCheckTime : "");
                    item.put("waitBtnTime", btnAppearTime != null ? btnAppearTime : "");
                    weekLessonsByDate.get(curDateStr).add(item);
                    totalParsedLessons++;
                }
            }

            if (anyDateInWeek != null) {
                Calendar cal = Calendar.getInstance();
                cal.setTime(anyDateInWeek);
                cal.set(Calendar.HOUR_OF_DAY, 0);
                cal.set(Calendar.MINUTE, 0);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);
                int dow = cal.get(Calendar.DAY_OF_WEEK);
                int diffToMon = (dow == Calendar.SUNDAY) ? -6 : (Calendar.MONDAY - dow);
                cal.add(Calendar.DAY_OF_MONTH, diffToMon);

                Map<String, JSONObject> currentWeekDays = new LinkedHashMap<>();
                for (int dIdx = 0; dIdx < 6; dIdx++) {
                    Date dDate = cal.getTime();
                    String dStr = df.format(dDate);
                    String dShortDate = shortDateFmt.format(dDate);
                    List<JSONObject> dayLessons = weekLessonsByDate.get(dStr);
                    if (dayLessons == null) dayLessons = new ArrayList<>();
                    dayLessons = mergeDuplicateLessons(dayLessons);
                    JSONArray lessonsArr = new JSONArray(dayLessons);

                    // Автоотметку и статусы сегодняшнего дня выполняем после сбора всех строк дня,
                    // чтобы точно знать, есть ли конфликт подгрупп в слоте.
                    if (todayStr.equals(dStr)) {
                        for (int k = 0; k < lessonsArr.length(); k++) {
                            JSONObject les = lessonsArr.optJSONObject(k);
                            if (les == null) continue;
                            String st = les.optString("startTime", "");
                            String subj = les.optString("subjectTitle", "");
                            String lType = les.optString("lessonType", "");
                            String teach = les.optString("teacher", "");
                            String rm = les.optString("room", "");
                            String rk = les.optString("ruleKey", "");
                            String rId = les.optString("raspId", "");
                            String wId = les.optString("weekId", "");
                            boolean done = les.optBoolean("checked", false);
                            boolean waitT = les.optBoolean("waitingTeacher", false);

                            boolean allowedBySubgroup = !hasSlotCompetitor(lessonsArr, k)
                                || storage.isSubgroupAllowed(dIdx, st, subj, teach, rm);
                            if (!allowedBySubgroup) continue;

                            boolean allowedBySmart = storage.isRuleAllowed(rk);

                            if (daemonEnabled) {
                                if (!allowedBySmart) {
                                    if (!rId.isEmpty() && storage.isNotifySkippedEnabled()) {
                                        String btnNotifyKey = "btn_" + todayStr + "_" + st + "_" + rk;
                                        if (!notifiedSkippedToday.contains(btnNotifyKey)) {
                                            notifiedSkippedToday.add(btnNotifyKey);
                                            String title = "🔔 Открылась отметка на паре (" + st + ")";
                                            String msg = subj + " (" + lType + ") — кнопка появилась в ЛК, но автоотметка выключена.";
                                            storage.addLog(title + ": " + msg);
                                            NotificationHelper.sendAlert(ctx, title, msg);
                                        }
                                    }
                                    if (currentWindowStart != null && currentWindowStart.equals(st)) {
                                        completedWindowsToday.add(st);
                                        waitingTeacherToday.remove(st);
                                        checkInTimeByStart.put(st, "пропуск");
                                    }
                                } else if (!rId.isEmpty() && !wId.isEmpty() && !done && !markedRaspIdsToday.contains(rId)) {
                                    if (isDelayElapsed(storage, st, rId)) {
                                        if (api.sendAndVerifyOpenZan(rId, wId)) {
                                            String nowStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                                            markedRaspIdsToday.add(rId);
                                            checkInTimeByStart.put(st, nowStr);
                                            checkInByMap.put(st, "auto");
                                            completedWindowsToday.add(st);
                                            waitingTeacherToday.remove(st);
                                            done = true;
                                            waitT = false;
                                            lastPollMarkedAny = true;
                                            les.put("checked", true);
                                            les.put("waitingTeacher", false);
                                            les.put("checkTime", nowStr);
                                            les.put("checkedBy", "auto");
                                            newlyChecked.add(subj + " (" + lType + ", в " + nowStr + ")");
                                        }
                                    }
                                }
                            }

                            if (done) {
                                String ct = les.optString("checkTime", "");
                                String by = les.optString("checkedBy", "auto");
                                completedWindowsToday.add(st);
                                waitingTeacherToday.remove(st);
                                if (!ct.isEmpty()) checkInTimeByStart.put(st, ct);
                                storage.markCheckedToday(todayStr, st, subj, ct, by, rId);
                            } else if (waitT) {
                                waitingTeacherToday.add(st);
                            } else {
                                waitingTeacherToday.remove(st);
                            }
                        }
                    }

                    JSONObject dayJson = new JSONObject();
                    dayJson.put("weekNum", 0);
                    dayJson.put("dowIdx", dIdx);
                    dayJson.put("shortDow", RU_DAYS_SHORT[dIdx]);
                    dayJson.put("shortDate", dShortDate);
                    dayJson.put("dateStr", dStr);
                    dayJson.put("title", RU_DAYS_FULL[dIdx] + " " + dStr);
                    dayJson.put("isOrange", todayStr.equals(dStr));
                    dayJson.put("lessons", lessonsArr);
                    currentWeekDays.put(dStr, dayJson);
                    cal.add(Calendar.DAY_OF_MONTH, 1);
                }

                if (semesterDaysArray.length() == 0) {
                    JSONArray arr = new JSONArray();
                    for (JSONObject dObj : currentWeekDays.values()) arr.put(dObj);
                    semesterDaysArray = arr;
                } else {
                    Set<String> updatedDates = new HashSet<>();
                    for (int i = 0; i < semesterDaysArray.length(); i++) {
                        JSONObject existingDay = semesterDaysArray.optJSONObject(i);
                        if (existingDay != null) {
                            String ds = existingDay.optString("dateStr", "");
                            if (currentWeekDays.containsKey(ds)) {
                                JSONObject updated = currentWeekDays.get(ds);
                                updated.put("weekNum", existingDay.optInt("weekNum", 1));
                                semesterDaysArray.put(i, updated);
                                updatedDates.add(ds);
                            }
                        }
                    }
                    for (Map.Entry<String, JSONObject> entry : currentWeekDays.entrySet()) {
                        if (!updatedDates.contains(entry.getKey())) {
                            semesterDaysArray.put(entry.getValue());
                        }
                    }
                }
                recalculateTodayIndex(storage);
                storage.writeText(AppStorage.FILE_SEMESTER_DAYS, semesterDaysArray.toString());
                storage.addLog("Расписание недели обновлено (пар: " + totalParsedLessons + ")");
            } else {
                storage.addLog("На текущей неделе занятий не найдено.");
            }

            if (!newlyChecked.isEmpty()) {
                String nowStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                for (String s : newlyChecked) {
                    String title = "✅ Отметился на паре в " + nowStr + "!";
                    storage.addLog(title + " — " + s);
                    NotificationHelper.sendAlert(ctx, title, s);
                }
            }
        } catch (Exception e) {
            if (!(e instanceof java.net.SocketTimeoutException)) {
                api.invalidateSession();
            }
            storage.addLog("Сервер медленно отвечает (" + e.getMessage() + ")");
        }
    }

    private static class SubjectAgg {
        String subject;
        int lecCount = 0;
        int pracCount = 0;
        int labCount = 0;
        int totalCount = 0;
        Set<String> types = new LinkedHashSet<>();
        Set<String> teachers = new LinkedHashSet<>();
    }

    public void scanFullSemester(
        final SutApiClient api,
        final AppStorage storage,
        final BonchBackgroundDaemon daemon,
        final String login,
        final String password
    ) {
        if (!api.isAuthenticated() && !api.authenticate(login, password, storage)) {
            daemon.onScanProgress(false, "Ошибка авторизации");
            return;
        }

        try {
            Pattern trPattern = Pattern.compile("<tr([^>]*)>(.*?)</tr>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
            Pattern dayNamePattern = Pattern.compile("(Понедельник|Вторник|Среда|Четверг|Пятница|Суббота|Воскресенье)", Pattern.CASE_INSENSITIVE);
            Pattern dateValPattern = Pattern.compile("(\\d{1,2}\\.\\d{2}\\.\\d{2,4})");
            Pattern timePattern = Pattern.compile("([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*[-–—]\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)");
            Pattern pairNumPattern = Pattern.compile("^\\s*([1-7])\\s*(?:пара|\\(\\s*\\))", Pattern.CASE_INSENSITIVE);
            Pattern zanPattern = Pattern.compile("open_zan\\s*\\(\\s*['\"]?(\\d+)['\"]?\\s*,\\s*['\"]?(\\d+)['\"]?\\s*\\)");
            Pattern startedPattern = Pattern.compile("занятие\\s+началось\\s*(\\d{1,2}[:.]\\d{2})", Pattern.CASE_INSENSITIVE);
            Pattern waitBtnPattern = Pattern.compile("Кнопка\\s+появится\\s+в\\s*(\\d{1,2}[:.]\\d{2})", Pattern.CASE_INSENSITIVE);
            Pattern boldCheckPat = Pattern.compile("<(b|strong)[^>]*>.*[А-Яа-яЁёA-Za-z]{3,}.*</\\1>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);

            SimpleDateFormat df = new SimpleDateFormat("dd.MM.yyyy", Locale.US);
            SimpleDateFormat shortDateFmt = new SimpleDateFormat("dd.MM", Locale.US);
            String todayStr = df.format(new Date());

            Map<String, SubjectAgg> subjectMap = new LinkedHashMap<>();
            TreeMap<Long, JSONObject> allDaysMap = new TreeMap<>();

            int maxKnownWeek = INITIAL_SCAN_WEEKS;
            int emptyAfterBase = 0;

            for (int week = 1; week <= MAX_SCAN_WEEKS; week++) {
                if (week > maxKnownWeek && emptyAfterBase >= 3) {
                    break;
                }
                int waitTicks = 0;
                while (pauseSemesterScan && waitTicks < 40) {
                    Thread.sleep(300L);
                    waitTicks++;
                }
                Thread.sleep(140L);

                String payload = "week=" + week;
                String html = "";
                try {
                    html = api.httpRequestFast("POST", SutApiClient.SCHEDULE_URL + "?" + payload, payload);
                    if (!isValidScheduleHtml(html)) {
                        html = api.httpRequestFast("GET", SutApiClient.SCHEDULE_URL + "?" + payload, null);
                    }
                } catch (Exception ignored) {}

                if (html != null && !html.isEmpty()) {
                    Matcher wmPag = SHOWWEEK_PAT.matcher(html);
                    while (wmPag.find()) {
                        try {
                            int foundW = Integer.parseInt(wmPag.group(1));
                            if (foundW > maxKnownWeek && foundW <= MAX_SCAN_WEEKS) {
                                maxKnownWeek = foundW;
                            }
                        } catch (Exception ignored) {}
                    }
                }

                int displayTotal = Math.max(maxKnownWeek, week);
                daemon.onScanProgress(true, "Загрузка семестра: " + week + " из " + displayTotal + "...");

                if (!isValidScheduleHtml(html)) {
                    if (week > INITIAL_SCAN_WEEKS) {
                        emptyAfterBase++;
                        if (emptyAfterBase >= 3 && week >= maxKnownWeek) break;
                    }
                    continue;
                }

                Matcher trMatcher = trPattern.matcher(html);
                Map<String, List<JSONObject>> weekLessonsByDate = new LinkedHashMap<>();
                Date anyDateInWeek = null;
                String curDateStr = null;
                String lastTimeRange = "";
                String lastStartTime = "";

                while (trMatcher.find()) {
                    String trInner = trMatcher.group(2);
                    String rowText = trInner.replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", " ").trim();
                    if (rowText.isEmpty()) continue;

                    Matcher tm = timePattern.matcher(rowText);
                    Matcher dm = dayNamePattern.matcher(rowText);
                    Matcher dateM = dateValPattern.matcher(rowText);

                    boolean hasTime = tm.find();
                    boolean hasDayName = dm.find();
                    boolean hasDate = dateM.find();

                    if (hasDayName && hasDate && !hasTime && rowText.length() < 160) {
                        String normDate = normalizeDateStr(dateM.group(1));
                        if (normDate != null) {
                            curDateStr = normDate;
                            lastTimeRange = "";
                            lastStartTime = "";
                            if (!weekLessonsByDate.containsKey(curDateStr)) {
                                weekLessonsByDate.put(curDateStr, new ArrayList<JSONObject>());
                            }
                            if (anyDateInWeek == null) {
                                try {
                                    anyDateInWeek = df.parse(curDateStr);
                                } catch (Exception ignored) {}
                            }
                        }
                        continue;
                    }

                    if (hasDayName && hasDate && hasTime) {
                        String normDate = normalizeDateStr(dateM.group(1));
                        if (normDate != null) {
                            curDateStr = normDate;
                            if (!weekLessonsByDate.containsKey(curDateStr)) {
                                weekLessonsByDate.put(curDateStr, new ArrayList<JSONObject>());
                            }
                            if (anyDateInWeek == null) {
                                try {
                                    anyDateInWeek = df.parse(curDateStr);
                                } catch (Exception ignored) {}
                            }
                        }
                    }

                    String timeRange = null;
                    String startTime = null;

                    if (hasTime) {
                        timeRange = tm.group(0);
                        int startH = Integer.parseInt(tm.group(1));
                        int startM = Integer.parseInt(tm.group(2));
                        startTime = String.format(Locale.US, "%02d:%02d", startH, startM);
                        lastTimeRange = timeRange;
                        lastStartTime = startTime;
                    } else {
                        Matcher pm = pairNumPattern.matcher(rowText);
                        if (pm.find() && PAIR_NUM_TO_TIME.containsKey(pm.group(1))) {
                            timeRange = PAIR_NUM_TO_TIME.get(pm.group(1));
                            startTime = timeRange.substring(0, 5);
                            lastTimeRange = timeRange;
                            lastStartTime = startTime;
                        } else if (curDateStr != null && !lastStartTime.isEmpty() && boldCheckPat.matcher(trInner).find()) {
                            timeRange = lastTimeRange;
                            startTime = lastStartTime;
                        } else {
                            continue;
                        }
                    }

                    String endTime = extractEndTime(timeRange, startTime);
                    List<ParsedRowDetails> variants = extractStructuredLessonsFromRow(trInner, timeRange);
                    Matcher zm = zanPattern.matcher(trInner);
                    String raspId = zm.find() ? zm.group(1) : "";
                    String weekId = !raspId.isEmpty() ? zm.group(2) : "";

                    for (ParsedRowDetails det : variants) {
                        if ("Предмет".equals(det.subject)) continue;

                        SubjectAgg agg = subjectMap.get(det.subject);
                        if (agg == null) {
                            agg = new SubjectAgg();
                            agg.subject = det.subject;
                            subjectMap.put(det.subject, agg);
                        }
                        agg.totalCount++;
                        if (!det.normType.isEmpty()) agg.types.add(det.normType);
                        if ("Лекция".equals(det.normType)) agg.lecCount++;
                        else if ("Лаба".equals(det.normType)) agg.labCount++;
                        else if ("Практика".equals(det.normType)) agg.pracCount++;

                        if (!det.teacher.isEmpty()) agg.teachers.add(det.teacher);

                        if (curDateStr != null) {
                            Matcher sm = startedPattern.matcher(rowText);
                            String startedAt = sm.find() ? sm.group(1) : "";
                            Matcher wm = waitBtnPattern.matcher(rowText);
                            String waitBtn = wm.find() ? wm.group(1) : "";
                            String lowerRow = rowText.toLowerCase(Locale.ROOT);
                            JSONObject persistedRec = todayStr.equals(curDateStr)
                                ? storage.findCheckedTodayRecord(todayStr, startTime, det.subject)
                                : null;
                            boolean hasUpdateZan = trInner.toLowerCase(Locale.ROOT).contains("update_zan(");
                            boolean htmlChecked = (!lowerRow.contains("не присутств") && (lowerRow.contains("вы присутствуете") || lowerRow.contains("присутствует")))
                                        || (!lowerRow.contains("не отмечен") && lowerRow.contains("отмечен"));
                            boolean waitingT = !htmlChecked && raspId.isEmpty() && (
                                lowerRow.contains("ждем начала")
                                || lowerRow.contains("ждём начала")
                                || lowerRow.contains("ожидайте начала")
                                || lowerRow.contains("преподаватель не начал")
                                || lowerRow.contains("занятие не начато")
                                || lowerRow.contains("занятие не началось")
                                || (hasUpdateZan && waitBtn.isEmpty())
                            );
                            boolean done = htmlChecked
                                        || (!startedAt.isEmpty() && raspId.isEmpty() && !hasUpdateZan && !waitingT && !todayStr.equals(curDateStr))
                                        || persistedRec != null
                                        || (todayStr.equals(curDateStr) && (completedWindowsToday.contains(startTime) || (!raspId.isEmpty() && markedRaspIdsToday.contains(raspId))));
                            String finalCheckTime = persistedRec != null ? persistedRec.optString("time", "") : "";
                            if (finalCheckTime.isEmpty()) {
                                finalCheckTime = !startedAt.isEmpty()
                                    ? startedAt
                                    : (todayStr.equals(curDateStr) && checkInTimeByStart.containsKey(startTime) ? checkInTimeByStart.get(startTime) : "");
                            }
                            String checkedByVal = persistedRec != null ? persistedRec.optString("by", "") : "";
                            if (checkedByVal.isEmpty() && todayStr.equals(curDateStr) && checkInByMap.containsKey(startTime)) {
                                checkedByVal = checkInByMap.get(startTime);
                            }
                            if (checkedByVal.isEmpty() && done) checkedByVal = "auto";

                            JSONObject lesObj = new JSONObject();
                            lesObj.put("time", timeRange);
                            lesObj.put("startTime", startTime);
                            lesObj.put("endTime", endTime);
                            lesObj.put("subjectTitle", det.subject);
                            lesObj.put("lessonType", det.normType);
                            lesObj.put("typeKey", det.typeKey);
                            lesObj.put("isControl", det.isControl);
                            lesObj.put("teacher", det.teacher);
                            lesObj.put("room", det.room);
                            lesObj.put("ruleKey", det.ruleKey);
                            lesObj.put("raspId", raspId);
                            lesObj.put("weekId", weekId);
                            lesObj.put("checked", done);
                            lesObj.put("checkedBy", checkedByVal);
                            lesObj.put("waitingTeacher", waitingT && !done);
                            lesObj.put("checkTime", finalCheckTime);
                            lesObj.put("waitBtnTime", waitBtn);
                            weekLessonsByDate.get(curDateStr).add(lesObj);
                        }
                    }
                }

                int weekLessonsCount = 0;
                for (List<JSONObject> listForDay : weekLessonsByDate.values()) {
                    if (listForDay != null) weekLessonsCount += listForDay.size();
                }

                if (anyDateInWeek != null && (week <= INITIAL_SCAN_WEEKS || weekLessonsCount > 0)) {
                    Calendar cal = Calendar.getInstance();
                    cal.setTime(anyDateInWeek);
                    cal.set(Calendar.HOUR_OF_DAY, 0);
                    cal.set(Calendar.MINUTE, 0);
                    cal.set(Calendar.SECOND, 0);
                    cal.set(Calendar.MILLISECOND, 0);
                    int dow = cal.get(Calendar.DAY_OF_WEEK);
                    int diffToMon = (dow == Calendar.SUNDAY) ? -6 : (Calendar.MONDAY - dow);
                    cal.add(Calendar.DAY_OF_MONTH, diffToMon);

                    for (int dIdx = 0; dIdx < 6; dIdx++) {
                        Date dDate = cal.getTime();
                        String dStr = df.format(dDate);
                        String dShortDate = shortDateFmt.format(dDate);
                        List<JSONObject> dayLessons = weekLessonsByDate.get(dStr);
                        if (dayLessons == null) dayLessons = new ArrayList<>();

                        JSONObject dayJson = new JSONObject();
                        dayJson.put("weekNum", week);
                        dayJson.put("dowIdx", dIdx);
                        dayJson.put("shortDow", RU_DAYS_SHORT[dIdx]);
                        dayJson.put("shortDate", dShortDate);
                        dayJson.put("dateStr", dStr);
                        dayJson.put("title", RU_DAYS_FULL[dIdx] + " " + dStr);
                        dayJson.put("isOrange", todayStr.equals(dStr));
                        dayLessons = mergeDuplicateLessons(dayLessons);
                        dayJson.put("lessons", new JSONArray(dayLessons));

                        allDaysMap.put(dDate.getTime(), dayJson);
                        cal.add(Calendar.DAY_OF_MONTH, 1);
                    }
                    if (weekLessonsCount > 0) {
                        emptyAfterBase = 0;
                        if (week > maxKnownWeek) maxKnownWeek = week;
                    } else if (week > INITIAL_SCAN_WEEKS) {
                        emptyAfterBase++;
                        if (emptyAfterBase >= 3 && week >= maxKnownWeek) break;
                    }
                } else if (week > INITIAL_SCAN_WEEKS) {
                    emptyAfterBase++;
                    if (emptyAfterBase >= 3 && week >= maxKnownWeek) break;
                }
            }

            daemon.onScanProgress(true, "Загрузка зачётов и экзаменов...");
            mergeMonthlyCalendarIntoSemester(api, storage, allDaysMap, subjectMap, todayStr);

            if (!allDaysMap.isEmpty()) {
                JSONArray fullSemesterDays = new JSONArray();
                for (JSONObject dObj : allDaysMap.values()) {
                    fullSemesterDays.put(dObj);
                }
                semesterDaysArray = fullSemesterDays;
                recalculateTodayIndex(storage);
                storage.writeText(AppStorage.FILE_SEMESTER_DAYS, semesterDaysArray.toString());
            }

            JSONArray newCatalog = new JSONArray();
            for (SubjectAgg agg : subjectMap.values()) {
                JSONObject sObj = new JSONObject();
                sObj.put("subject", agg.subject);
                sObj.put("lecCount", agg.lecCount);
                sObj.put("pracCount", agg.pracCount);
                sObj.put("labCount", agg.labCount);
                sObj.put("types", new JSONArray(agg.types));
                sObj.put("total", agg.totalCount);
                StringBuilder tb = new StringBuilder();
                for (String t : agg.teachers) {
                    if (tb.length() > 0) tb.append(", ");
                    tb.append(t);
                }
                sObj.put("teachers", tb.length() > 0 ? tb.toString() : "Не указан");
                newCatalog.put(sObj);
            }

            smartCatalogArray = newCatalog;
            storage.writeText(AppStorage.FILE_SMART_CATALOG, smartCatalogArray.toString());
            storage.addLog("Семестр сохранён (" + smartCatalogArray.length() + " предм., недель: " + maxKnownWeek + ")");
            daemon.onScanProgress(false, "Семестр сохранён");
        } catch (Exception e) {
            storage.addLog("Ошибка анализа семестра: " + e.getMessage());
            daemon.onScanProgress(false, "Ошибка анализа");
        }
    }

    private void mergeMonthlyCalendarIntoSemester(
        SutApiClient api,
        AppStorage storage,
        TreeMap<Long, JSONObject> allDaysMap,
        Map<String, SubjectAgg> subjectMap,
        String todayStr
    ) {
        SimpleDateFormat df = new SimpleDateFormat("dd.MM.yyyy", Locale.US);
        SimpleDateFormat shortDateFmt = new SimpleDateFormat("dd.MM", Locale.US);

        Pattern selMonthPat = Pattern.compile(
            "<select[^>]*name=[\"']?month[\"']?[^>]*>.*?<option[^>]*value=[\"']?(\\d{1,2})[\"']?[^>]*selected",
            Pattern.DOTALL | Pattern.CASE_INSENSITIVE
        );
        Pattern selYearPat = Pattern.compile(
            "<select[^>]*name=[\"']?year[\"']?[^>]*>.*?<option[^>]*value=[\"']?(\\d{4})[\"']?[^>]*selected",
            Pattern.DOTALL | Pattern.CASE_INSENSITIVE
        );
        Pattern trPat = Pattern.compile("<tr[^>]*>(.*?)</tr>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
        Pattern tdPat = Pattern.compile("<td[^>]*>(.*?)</td>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
        Pattern leadBoldNumPat = Pattern.compile("^\\s*(?:<[^>]+>\\s*)*<b[^>]*>\\s*(\\d{1,2})\\s*</b>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
        Pattern calLessonPat = Pattern.compile(
            "<b[^>]*>([^<]+)</b>\\s*<br\\s*/?>\\s*<i[^>]*>(.*?)</i>\\s*<br\\s*/?>(.*?)<b[^>]*>\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*[-–—]\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*</b>(.*?)(?=<b[^>]*>[^<]+</b>\\s*<br\\s*/?>\\s*<i[^>]*>|$)",
            Pattern.DOTALL | Pattern.CASE_INSENSITIVE
        );

        int mergedControls = 0;
        int mergedTotal = 0;
        Set<String> processedYearMonths = new HashSet<>();

        Calendar baseCal = Calendar.getInstance();
        for (int offset = 0; offset <= 2; offset++) {
            try {
                Calendar targetCal = (Calendar) baseCal.clone();
                targetCal.set(Calendar.DAY_OF_MONTH, 1);
                targetCal.add(Calendar.MONTH, offset);
                int reqMonth = targetCal.get(Calendar.MONTH) + 1;
                int reqYear = targetCal.get(Calendar.YEAR);

                String payload = String.format(Locale.US, "month=%02d&year=%04d", reqMonth, reqYear);
                String html = "";
                try {
                    html = api.httpRequestFast("POST", SutApiClient.CALENDAR_SCHEDULE_URL + "?" + payload, payload);
                    if (html == null || !html.toLowerCase(Locale.ROOT).contains("<table")) {
                        html = api.httpRequestFast("GET", SutApiClient.CALENDAR_SCHEDULE_URL + "?" + payload, null);
                    }
                } catch (Exception ignored) {}

                if (html == null || !html.toLowerCase(Locale.ROOT).contains("<table")) {
                    continue;
                }

                int actualMonth = reqMonth;
                int actualYear = reqYear;
                Matcher mm = selMonthPat.matcher(html);
                if (mm.find()) {
                    try { actualMonth = Integer.parseInt(mm.group(1)); } catch (Exception ignored) {}
                }
                Matcher ym = selYearPat.matcher(html);
                if (ym.find()) {
                    try { actualYear = Integer.parseInt(ym.group(1)); } catch (Exception ignored) {}
                }

                String ymKey = actualYear + "-" + actualMonth;
                if (processedYearMonths.contains(ymKey)) continue;
                processedYearMonths.add(ymKey);

                Matcher trMat = trPat.matcher(html);
                while (trMat.find()) {
                    List<String> tds = new ArrayList<>();
                    Matcher tdMat = tdPat.matcher(trMat.group(1));
                    while (tdMat.find()) {
                        tds.add(tdMat.group(1));
                    }
                    if (tds.size() < 7) continue;

                    String weekPlain = tds.get(0).replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replaceAll("\\s+", "").trim();
                    if (!weekPlain.matches("^\\d{1,2}$")) continue;
                    int weekNum = Integer.parseInt(weekPlain);

                    for (int col = 1; col < tds.size() && col <= 7; col++) {
                        String cellHtml = tds.get(col);
                        Matcher dayNumMat = leadBoldNumPat.matcher(cellHtml);
                        if (!dayNumMat.find()) continue;
                        int dayNum = Integer.parseInt(dayNumMat.group(1));
                        String restHtml = cellHtml.substring(dayNumMat.end());
                        if (!restHtml.toLowerCase(Locale.ROOT).contains("<i")) continue;

                        Calendar dayCal = Calendar.getInstance();
                        dayCal.clear();
                        dayCal.set(actualYear, actualMonth - 1, dayNum, 0, 0, 0);
                        dayCal.set(Calendar.MILLISECOND, 0);
                        Date dDate = dayCal.getTime();
                        int dowIdx = calcDowIdxFromDate(dDate);
                        if (dowIdx < 0 || dowIdx >= 6) continue;

                        String dStr = df.format(dDate);
                        String dShortDate = shortDateFmt.format(dDate);

                        List<JSONObject> parsedLessons = new ArrayList<>();
                        Matcher lesMat = calLessonPat.matcher(restHtml);
                        while (lesMat.find()) {
                            String subject = lesMat.group(1)
                                .replace("&nbsp;", " ")
                                .replaceAll("\\s+", " ")
                                .trim();
                            String rawType = lesMat.group(2)
                                .replaceAll("<[^>]+>", " ")
                                .replace("&nbsp;", " ")
                                .replaceAll("\\s+", " ")
                                .trim();
                            String teacher = lesMat.group(3)
                                .replaceAll("<[^>]+>", " ")
                                .replace("&nbsp;", " ")
                                .replace(";", ",")
                                .replaceAll("\\s*,\\s*", ", ")
                                .replaceAll("\\s+", " ")
                                .trim();
                            String startTime = String.format(Locale.US, "%02d:%02d",
                                Integer.parseInt(lesMat.group(4)), Integer.parseInt(lesMat.group(5)));
                            String endTime = String.format(Locale.US, "%02d:%02d",
                                Integer.parseInt(lesMat.group(6)), Integer.parseInt(lesMat.group(7)));
                            String timeRange = startTime + "-" + endTime;

                            String rawRoom = lesMat.group(8)
                                .replaceAll("(?is)<small[^>]*>.*?</small>", " ")
                                .replaceAll("(?i)<br\\s*/?>", " ")
                                .replaceAll("<[^>]+>", " ")
                                .replace("&nbsp;", " ")
                                .replaceAll("\\s+", " ")
                                .trim();
                            String room = formatRoomClean(rawRoom);

                            if (subject.isEmpty()) continue;

                            LessonTypeInfo typeInfo = classifyLessonType(rawType);
                            String ruleKey = subject + "||" + typeInfo.label;

                            JSONObject lesObj = new JSONObject();
                            lesObj.put("time", timeRange);
                            lesObj.put("startTime", startTime);
                            lesObj.put("endTime", endTime);
                            lesObj.put("subjectTitle", subject);
                            lesObj.put("lessonType", typeInfo.label);
                            lesObj.put("typeKey", typeInfo.typeKey);
                            lesObj.put("isControl", typeInfo.isControl);
                            lesObj.put("teacher", teacher);
                            lesObj.put("room", room);
                            lesObj.put("ruleKey", ruleKey);
                            lesObj.put("raspId", "");
                            lesObj.put("weekId", "");
                            lesObj.put("checked", false);
                            lesObj.put("checkedBy", "");
                            lesObj.put("waitingTeacher", false);
                            lesObj.put("checkTime", "");
                            lesObj.put("waitBtnTime", "");
                            parsedLessons.add(lesObj);

                            SubjectAgg agg = subjectMap.get(subject);
                            if (agg == null) {
                                agg = new SubjectAgg();
                                agg.subject = subject;
                                subjectMap.put(subject, agg);
                            }
                            if (!typeInfo.label.isEmpty()) agg.types.add(typeInfo.label);
                            if (!teacher.isEmpty()) agg.teachers.add(teacher);
                        }

                        if (parsedLessons.isEmpty()) continue;

                        JSONObject existingDay = allDaysMap.get(dDate.getTime());
                        if (existingDay == null) {
                            JSONObject dayJson = new JSONObject();
                            dayJson.put("weekNum", weekNum);
                            dayJson.put("dowIdx", dowIdx);
                            dayJson.put("shortDow", RU_DAYS_SHORT[dowIdx]);
                            dayJson.put("shortDate", dShortDate);
                            dayJson.put("dateStr", dStr);
                            dayJson.put("title", RU_DAYS_FULL[dowIdx] + " " + dStr);
                            dayJson.put("isOrange", todayStr.equals(dStr));
                            dayJson.put("lessons", new JSONArray(mergeDuplicateLessons(parsedLessons)));
                            allDaysMap.put(dDate.getTime(), dayJson);
                            for (JSONObject pl : parsedLessons) {
                                mergedTotal++;
                                if (pl.optBoolean("isControl", false)) mergedControls++;
                            }
                        } else {
                            JSONArray existingArr = existingDay.optJSONArray("lessons");
                            List<JSONObject> mergedList = new ArrayList<>();
                            if (existingArr != null) {
                                for (int k = 0; k < existingArr.length(); k++) {
                                    JSONObject item = existingArr.optJSONObject(k);
                                    if (item != null) mergedList.add(item);
                                }
                            }

                            for (JSONObject calLes : parsedLessons) {
                                String cStart = calLes.optString("startTime", "");
                                String cSubj = calLes.optString("subjectTitle", "").trim().toLowerCase(Locale.ROOT);
                                String cTeach = calLes.optString("teacher", "").trim().toLowerCase(Locale.ROOT);
                                boolean matched = false;

                                for (JSONObject ex : mergedList) {
                                    String eStart = ex.optString("startTime", "");
                                    String eSubj = ex.optString("subjectTitle", "").trim().toLowerCase(Locale.ROOT);
                                    String eTeach = ex.optString("teacher", "").trim().toLowerCase(Locale.ROOT);
                                    if (cStart.equals(eStart) && cSubj.equals(eSubj)
                                        && (cTeach.isEmpty() || eTeach.isEmpty() || cTeach.equals(eTeach))) {
                                        matched = true;
                                        if (calLes.optBoolean("isControl", false) && !ex.optBoolean("isControl", false)) {
                                            ex.put("lessonType", calLes.optString("lessonType", ""));
                                            ex.put("typeKey", calLes.optString("typeKey", ""));
                                            ex.put("isControl", true);
                                            ex.put("ruleKey", calLes.optString("ruleKey", ""));
                                            mergedControls++;
                                        }
                                        break;
                                    }
                                }

                                if (!matched) {
                                    mergedList.add(calLes);
                                    mergedTotal++;
                                    if (calLes.optBoolean("isControl", false)) mergedControls++;
                                }
                            }

                            java.util.Collections.sort(mergedList, new java.util.Comparator<JSONObject>() {
                                @Override
                                public int compare(JSONObject a, JSONObject b) {
                                    return a.optString("startTime", "").compareTo(b.optString("startTime", ""));
                                }
                            });
                            existingDay.put("lessons", new JSONArray(mergeDuplicateLessons(mergedList)));
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        if (mergedTotal > 0 || mergedControls > 0) {
            storage.addLog("Помесячное расписание: добавлено пар " + mergedTotal + ", зачётов/экзаменов " + mergedControls);
        }
    }
}