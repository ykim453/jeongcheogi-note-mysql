package com.jeongcheogi.note.visit;

import com.jeongcheogi.note.config.AppProperties;
import com.jeongcheogi.note.error.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class VisitService {
    private static final Logger log = LoggerFactory.getLogger(VisitService.class);
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final List<String> SITES = List.of("note");
    private static final Set<String> SITE_SET = Set.copyOf(SITES);
    private static final Pattern UUID_PATTERN = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

    private final StudyVisitRepository visitRepo;
    private final VisitSettingRepository settingRepo;
    private final AppProperties props;

    public VisitService(StudyVisitRepository visitRepo, VisitSettingRepository settingRepo, AppProperties props) {
        this.visitRepo = visitRepo;
        this.settingRepo = settingRepo;
        this.props = props;
    }

    public record VisitRequest(String site, String visitor) {}
    public record PeriodStat(int days, int visitors, int returning) {}
    public record DailyStat(String day, int visitors, int returning) {}
    public record SiteReport(String site, List<PeriodStat> periods, List<DailyStat> daily) {}
    public record VisitReport(String today, List<SiteReport> sites) {}

    @Transactional
    public void recordVisit(String rawSite, String rawVisitor) {
        String site = rawSite == null ? "" : rawSite.trim().toLowerCase(Locale.ROOT);
        String visitor = rawVisitor == null ? "" : rawVisitor.trim().toLowerCase(Locale.ROOT);
        if (!SITE_SET.contains(site) || !UUID_PATTERN.matcher(visitor).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "방문 집계 형식이 올바르지 않아요.", "invalid_visit");
        }
        LocalDate today = LocalDate.now(KST);
        VisitSetting setting = ensureSetting();
        if (setting.getLastPurge() == null || setting.getLastPurge().isBefore(today)) {
            visitRepo.deleteOlderThan(today.minusDays(89));
            setting.setLastPurge(today);
            settingRepo.save(setting);
        }
        StudyVisitId id = new StudyVisitId(site, today, visitor);
        if (!visitRepo.existsById(id)) {
            try {
                visitRepo.saveAndFlush(new StudyVisit(site, today, visitor));
            } catch (DataIntegrityViolationException ignored) {
                // Concurrent duplicate insert on same day/visitor is idempotent.
            }
        }
    }

    @Transactional
    public VisitReport buildReport(String rawCode) {
        String code = rawCode == null ? "" : rawCode.replaceAll("[\\s-]+", "").toLowerCase(Locale.ROOT);
        String expected = resolveExpectedReadCode();
        if (code.isEmpty() || !MessageDigest.isEqual(
            code.getBytes(StandardCharsets.UTF_8),
            expected.getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "조회 코드가 맞지 않습니다.", "denied");
        }

        LocalDate today = LocalDate.now(KST);
        LocalDate historyStart = today.minusDays(89);
        LocalDate recentStart = today.minusDays(29);
        List<StudyVisit> rows = visitRepo.findBetween(historyStart, today);

        Map<String, Map<String, LocalDate>> firstDayBySite = new HashMap<>();
        for (String site : SITES) {
            firstDayBySite.put(site, new HashMap<>());
        }
        for (StudyVisit v : rows) {
            Map<String, LocalDate> siteFirst = firstDayBySite.get(v.getSite());
            if (siteFirst != null) {
                siteFirst.merge(v.getVisitorId(), v.getVisitDay(), (a, b) -> a.isBefore(b) ? a : b);
            }
        }

        List<SiteReport> siteReports = new ArrayList<>();
        for (String site : SITES) {
            Map<String, LocalDate> firstDays = firstDayBySite.get(site);
            List<StudyVisit> siteRecent = rows.stream()
                .filter(v -> site.equals(v.getSite()) && !v.getVisitDay().isBefore(recentStart))
                .toList();

            List<PeriodStat> periods = new ArrayList<>();
            for (int days : new int[]{1, 7, 30}) {
                LocalDate threshold = today.minusDays(days);
                Set<String> allVisitors = new HashSet<>();
                Set<String> returningVisitors = new HashSet<>();
                for (StudyVisit v : siteRecent) {
                    if (v.getVisitDay().isAfter(threshold)) {
                        allVisitors.add(v.getVisitorId());
                        LocalDate first = firstDays.get(v.getVisitorId());
                        if (first != null && v.getVisitDay().isAfter(first)) {
                            returningVisitors.add(v.getVisitorId());
                        }
                    }
                }
                periods.add(new PeriodStat(days, allVisitors.size(), returningVisitors.size()));
            }

            List<DailyStat> daily = new ArrayList<>();
            for (int offset = 29; offset >= 0; offset--) {
                LocalDate day = today.minusDays(offset);
                int total = 0;
                int returning = 0;
                for (StudyVisit v : siteRecent) {
                    if (day.equals(v.getVisitDay())) {
                        total++;
                        LocalDate first = firstDays.get(v.getVisitorId());
                        if (first != null && day.isAfter(first)) {
                            returning++;
                        }
                    }
                }
                daily.add(new DailyStat(day.toString(), total, returning));
            }
            siteReports.add(new SiteReport(site, periods, daily));
        }

        return new VisitReport(today.toString(), siteReports);
    }

    private String resolveExpectedReadCode() {
        String configured = props.getVisits().getReadCode();
        if (configured != null && !configured.isBlank()) {
            return configured.replaceAll("[\\s-]+", "").toLowerCase(Locale.ROOT);
        }
        return ensureSetting().getReadCode();
    }

    private VisitSetting ensureSetting() {
        return settingRepo.findById(1).orElseGet(() -> {
            String configured = props.getVisits().getReadCode();
            String code = (configured != null && !configured.isBlank())
                ? configured.replaceAll("[\\s-]+", "").toLowerCase(Locale.ROOT)
                : UUID.randomUUID().toString().replace("-", "");
            if (configured == null || configured.isBlank()) {
                log.info("Generated initial visit metrics read_code (set VISITS_READ_CODE env var to override).");
            }
            return settingRepo.saveAndFlush(new VisitSetting(1, code, null));
        });
    }
}
