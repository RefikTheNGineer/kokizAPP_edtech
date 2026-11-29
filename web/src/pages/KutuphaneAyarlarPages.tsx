import React, { useMemo, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Volume2,
  Vibrate
} from 'lucide-react';
import { useKokiz } from '../context/KokizContext';
import { FAQ_ITEMS, LIBRARY_ENTRIES, UNIVERSITY_DEPARTMENT_PRESETS } from '../data/seedData';
import {
  clearSessionGeminiApiKey,
  getAiRuntimeStatus,
  getMaskedSessionGeminiApiKey,
  hasSessionGeminiApiKey,
  setSessionGeminiApiKey
} from '../services/ai';
import {
  EDUCATION_LEVEL_LABELS,
  EducationLevel,
  KokizThemeMode,
  THEME_LABELS
} from '../types/kokiz';
import { AccentTag, KOKIZ_PROJECT_LINKS } from '../components/KokizChrome';
import { KokizSwitch, LegalSecurityCenterCard } from '../components/LegalSecurity';

export const KutuphanePage: React.FC = () => {
  const { bookmarkedTopicIds, toggleBookmark } = useKokiz();
  const [query, setQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('Tümü');

  const topics = useMemo(
    () => ['Tümü', ...Array.from(new Set(LIBRARY_ENTRIES.map((e) => e.topic)))],
    []
  );

  const filtered = useMemo(() => {
    return LIBRARY_ENTRIES.filter((entry) => {
      const matchesTopic = selectedTopic === 'Tümü' || entry.topic === selectedTopic;
      const q = query.trim().toLowerCase();
      const matchesQ =
        !q ||
        entry.misconceptionName.toLowerCase().includes(q) ||
        entry.commonMistake.toLowerCase().includes(q) ||
        entry.rootHint.toLowerCase().includes(q) ||
        entry.topic.toLowerCase().includes(q);
      return matchesTopic && matchesQ;
    });
  }, [query, selectedTopic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kokiz-header-split">
        <div>
          <div className="kokiz-eyebrow" style={{ color: 'var(--cyan-bright)' }}>
            Kavram ve Yanılgı Rehberi
          </div>
          <h1
            className="font-headline"
            style={{ fontSize: 26, lineHeight: '32px', fontWeight: 700, color: 'var(--ink-primary)', marginTop: 4 }}
          >
            Kütüphane
          </h1>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <span className="font-mono" style={{ fontSize: 12, color: 'var(--ink-tertiary)' }}>
            KAYIT: {filtered.length} / {LIBRARY_ENTRIES.length}
          </span>
          <span className="font-mono" style={{ fontSize: 12, color: 'var(--violet-bright)' }}>
            YER İMİ: {bookmarkedTopicIds.length}
          </span>
        </div>
      </div>

      {/* Minimalist Search & Topic Filter Bar */}
      <div className="kokiz-filter-bar">
        <div style={{ position: 'relative' }}>
          <Search
            size={17}
            style={{
              position: 'absolute',
              left: 14,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-tertiary)'
            }}
          />
          <input
            className="kokiz-input"
            style={{ paddingLeft: 40 }}
            placeholder="Yanılgı adı, konu veya kök ipucu ara..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="kokiz-chip-scroll">
          {topics.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => setSelectedTopic(topic)}
              className={`kokiz-chip ${selectedTopic === topic ? 'selected' : ''}`}
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {/* Hairline-Divided Aligned Library Entries */}
      <div className="kokiz-row-table">
        {filtered.length === 0 ? (
          <div className="kokiz-row-item" style={{ textAlign: 'center', padding: 28 }}>
            <p style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>
              Aramana veya seçili konuya uygun kayıt bulunamadı.
            </p>
          </div>
        ) : (
          filtered.map((entry, idx) => {
            const bookmarked = bookmarkedTopicIds.includes(entry.id);
            return (
              <div key={entry.id} className="kokiz-row-item kokiz-library-row-grid">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span className="font-mono" style={{ fontSize: 11.5, color: 'var(--ink-tertiary)' }}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="kokiz-eyebrow" style={{ color: 'var(--cyan-bright)', fontSize: 10.5 }}>
                        {entry.subject} • {entry.topic}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="kokiz-icon-btn"
                      onClick={() => toggleBookmark(entry.id)}
                      aria-label={bookmarked ? 'Yer imini kaldır' : 'Yer imine ekle'}
                    >
                      {bookmarked ? (
                        <BookmarkCheck size={18} style={{ color: 'var(--violet-bright)' }} />
                      ) : (
                        <Bookmark size={18} style={{ color: 'var(--ink-tertiary)' }} />
                      )}
                    </button>
                  </div>

                  <h3
                    className="font-headline"
                    style={{ fontSize: 17, lineHeight: '23px', fontWeight: 700, color: 'var(--ink-primary)', marginTop: 4 }}
                  >
                    {entry.misconceptionName}
                  </h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ paddingBottom: 8, borderBottom: '1px solid var(--surface-outline-subtle)' }}>
                    <div className="kokiz-eyebrow" style={{ fontSize: 10, color: 'var(--amber-bright)' }}>
                      Sık Yapılan Hata
                    </div>
                    <p style={{ fontSize: 13, lineHeight: '19px', color: 'var(--ink-primary)', marginTop: 3 }}>
                      {entry.commonMistake}
                    </p>
                  </div>
                  <div style={{ paddingBottom: 8, borderBottom: '1px solid var(--surface-outline-subtle)' }}>
                    <div className="kokiz-eyebrow" style={{ fontSize: 10, color: 'var(--cyan-bright)' }}>
                      Kök İpucu
                    </div>
                    <p style={{ fontSize: 13, lineHeight: '19px', color: 'var(--ink-secondary)', marginTop: 3 }}>
                      {entry.rootHint}
                    </p>
                  </div>
                  <div>
                    <div className="kokiz-eyebrow" style={{ fontSize: 10, color: 'var(--violet-bright)' }}>
                      Hızlı Kontrol
                    </div>
                    <p style={{ fontSize: 13, lineHeight: '19px', color: 'var(--ink-secondary)', marginTop: 3 }}>
                      {entry.quickCheck}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const YardimKvkkPage: React.FC = () => {
  const { prefs, setKvkkConsent, openLegalDoc } = useKokiz();
  const [expandedId, setExpandedId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="kokiz-header-split">
        <div>
          <div className="kokiz-eyebrow" style={{ color: 'var(--cyan-bright)' }}>
            Destek ve Veri Güvenliği
          </div>
          <h1
            className="font-headline"
            style={{ fontSize: 26, lineHeight: '32px', fontWeight: 700, color: 'var(--ink-primary)', marginTop: 4 }}
          >
            Yardım / KVKK
          </h1>
        </div>
        <div className="font-mono" style={{ fontSize: 12, color: 'var(--ink-tertiary)', justifySelf: 'end' }}>
          ANONİM ANALİZ STANDARDI
        </div>
      </div>

      <LegalSecurityCenterCard
        kvkkConsent={prefs.kvkkConsent}
        analyticsCookiesEnabled={prefs.analyticsCookiesEnabled}
        onToggleKvkkConsent={setKvkkConsent}
        onOpenDocument={openLegalDoc}
      />

      <div>
        <h2 className="font-headline" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 10 }}>
          Sık Sorulan Sorular
        </h2>
        <div className="kokiz-row-table">
          {FAQ_ITEMS.map((faq, idx) => {
            const expanded = expandedId === faq.id;
            return (
              <button
                key={faq.id}
                type="button"
                onClick={() => setExpandedId(expanded ? null : faq.id)}
                className="kokiz-row-item"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="font-mono" style={{ fontSize: 11.5, color: 'var(--violet-bright)' }}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-headline" style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-primary)' }}>
                      {faq.question}
                    </span>
                  </div>
                  {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </div>
                {expanded && (
                  <p style={{ marginTop: 10, paddingLeft: 26, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    {faq.answer}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="kokiz-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} style={{ color: 'var(--violet-bright)' }} />
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
            Yasal ve Veri Koruma İlkeleri
          </h3>
        </div>
        <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: '21px' }}>
          <li>Yapay zekâ isteklerine ad, soyad, okul adı ve e-posta adresi asla eklenmez.</li>
          <li>Bireysel şifreler yalnızca yerel tuzlanmış PBKDF2-HMAC-SHA256 özeti olarak tutulur.</li>
          <li>Misafir deneme modunda her araç 1 kez üyelik gerektirmeden test edilebilir.</li>
          <li>KVKK onayını istediğin anda tek dokunuşla kapatabilirsin.</li>
        </ul>
      </div>

      <div className="kokiz-card" style={{ padding: 18 }}>
        <div className="kokiz-eyebrow" style={{ color: 'var(--cyan-bright)' }}>
          Hakkında ve Erişim
        </div>
        <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)', marginTop: 4 }}>
          Proje Bağlantıları
        </h3>
        <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
          kökiz web sürümüne ve Google AI Studio proje ortamına aşağıdaki bağlantılardan doğrudan ulaşabilirsin.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
          {KOKIZ_PROJECT_LINKS.map((link) => (
            <a
              key={link.id}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="kokiz-ext-link"
              style={{ padding: '8px 14px', minHeight: 44 }}
              data-testid={`about_link_${link.id}`}
            >
              <span>{link.label}</span>
              <ExternalLink size={14} style={{ color: 'var(--cyan-bright)', flexShrink: 0 }} />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AyarlarPage: React.FC = () => {
  const {
    prefs,
    setThemeMode,
    setSoundEnabled,
    setTtsEnabled,
    setVibrationEnabled,
    setNotificationsEnabled,
    setKvkkConsent,
    educationLevel,
    setEducationLevel,
    universityDepartment,
    setUniversityDepartment,
    isSignedIn,
    localMember,
    openAuthSheet,
    openLegalDoc,
    resetGuestDemo,
    resetToWelcome,
    showBanner
  } = useKokiz();

  const [sessionKeyInput, setSessionKeyInput] = useState('');
  const [showSessionKey, setShowSessionKey] = useState(false);
  const [sessionKeyActive, setSessionKeyActive] = useState(() => hasSessionGeminiApiKey());
  const [maskedSessionKey, setMaskedSessionKey] = useState(() => getMaskedSessionGeminiApiKey());
  const aiStatus = getAiRuntimeStatus();

  const handleSaveSessionKey = () => {
    const saved = setSessionGeminiApiKey(sessionKeyInput);
    setSessionKeyActive(saved);
    setMaskedSessionKey(getMaskedSessionGeminiApiKey());
    if (saved) {
      setSessionKeyInput('');
      showBanner('Gemini API anahtarı yalnızca bu tarayıcı oturumuna (sessionStorage) kaydedildi.');
    } else {
      showBanner('Geçerli bir Gemini API anahtarı girilmedi.');
    }
  };

  const handleClearSessionKey = () => {
    clearSessionGeminiApiKey();
    setSessionKeyActive(false);
    setMaskedSessionKey('');
    setSessionKeyInput('');
    const nextStatus = getAiRuntimeStatus();
    showBanner(
      nextStatus.hasLiveAi
        ? `Oturum anahtarı temizlendi; ${nextStatus.label} ile devam ediliyor.`
        : 'Oturumdaki Gemini API anahtarı temizlendi; Misafir / Demo Modu aktif.'
    );
  };

  const themeOptions: { mode: KokizThemeMode; icon: React.ReactNode }[] = [
    { mode: 'warm_linen', icon: <Palette size={17} /> },
    { mode: 'pure_black', icon: <Moon size={17} /> },
    { mode: 'light', icon: <Sun size={17} /> }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kokiz-header-split">
        <div>
          <div className="kokiz-eyebrow" style={{ color: 'var(--violet-bright)' }}>
            Kişiselleştirme ve Kontrol
          </div>
          <h1
            className="font-headline"
            style={{ fontSize: 26, lineHeight: '32px', fontWeight: 700, color: 'var(--ink-primary)', marginTop: 4 }}
          >
            Ayarlar
          </h1>
        </div>
        <div className="font-mono" style={{ fontSize: 12, color: 'var(--cyan-bright)', justifySelf: 'end' }}>
          TEMA: {THEME_LABELS[prefs.themeMode].toUpperCase()}
        </div>
      </div>

      {/* Theme Selector */}
      <div className="kokiz-card" style={{ padding: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
          Görünüm Teması
        </div>
        <p style={{ fontSize: 12, color: 'var(--ink-tertiary)', marginTop: 3 }}>
          Sıcak Keten, Tam Siyah ve Aydınlık temaları arasında anında geçiş yap.
        </p>
        <div className="kokiz-grid-3" style={{ marginTop: 12 }}>
          {themeOptions.map((opt) => {
            const active = prefs.themeMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => setThemeMode(opt.mode)}
                style={{
                  minHeight: 54,
                  borderRadius: 8,
                  padding: '8px',
                  background: active ? 'var(--violet-container)' : 'var(--bg-secondary)',
                  border: `${active ? '1.5px' : '1px'} solid ${
                    active ? 'var(--violet)' : 'var(--surface-outline-subtle)'
                  }`,
                  color: active ? 'var(--violet-bright)' : 'var(--ink-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontFamily: 'Space Grotesk, Plus Jakarta Sans, sans-serif',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {opt.icon}
                <span>{THEME_LABELS[opt.mode]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Education & Feedback */}
      <div className="kokiz-card" style={{ padding: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
          Eğitim Kademesi ve Geri Bildirim
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          {(['lise', 'universite'] as EducationLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setEducationLevel(lvl)}
              className={`kokiz-chip ${educationLevel === lvl ? 'cyan-selected' : ''}`}
            >
              {EDUCATION_LEVEL_LABELS[lvl]}
            </button>
          ))}
        </div>

        {educationLevel === 'universite' && (
          <div style={{ marginTop: 12 }}>
            <input
              className="kokiz-input"
              placeholder="Üniversite Bölümü"
              value={universityDepartment}
              onChange={(e) => setUniversityDepartment(e.target.value.slice(0, 80))}
            />
            <div className="kokiz-chip-scroll" style={{ marginTop: 8 }}>
              {UNIVERSITY_DEPARTMENT_PRESETS.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setUniversityDepartment(dept)}
                  className={`kokiz-chip ${universityDepartment === dept ? 'selected' : ''}`}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>
        )}

        <hr className="kokiz-divider" style={{ margin: '14px 0' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SettingToggleRow
            icon={<Volume2 size={18} style={{ color: 'var(--cyan-bright)' }} />}
            title="Oyun ve Soru Ses Efektleri"
            subtitle="Doğru/yanlış geri bildirim tonlarını çalar"
            checked={prefs.soundEnabled}
            onChange={setSoundEnabled}
          />
          <SettingToggleRow
            icon={<Volume2 size={18} style={{ color: 'var(--violet-bright)' }} />}
            title="Sesli Okuma (TTS)"
            subtitle="kökiz Sohbet yanıtlarını sesli dinleme düğmesini açar"
            checked={prefs.ttsEnabled}
            onChange={setTtsEnabled}
          />
          <SettingToggleRow
            icon={<Vibrate size={18} style={{ color: 'var(--amber-bright)' }} />}
            title="Yanlış Cevapta Titreşim"
            subtitle="Desteklenen cihazlarda yanlış yanıtta kısa dokunsal uyarı verir"
            checked={prefs.vibrationEnabled}
            onChange={setVibrationEnabled}
          />
          <SettingToggleRow
            icon={<Bell size={18} style={{ color: 'var(--success)' }} />}
            title="Çalışma Hatırlatıcıları"
            subtitle={`Günlük hatırlatma saati: ${prefs.reminderTime}`}
            checked={prefs.notificationsEnabled}
            onChange={setNotificationsEnabled}
          />
        </div>
      </div>

      {/* Account & Privacy */}
      <div className="kokiz-card" style={{ padding: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
          Üyelik, KVKK ve Çerezler
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
          {isSignedIn
            ? localMember
              ? `Aktif yerel üye: ${localMember.firstName} ${localMember.lastName} (${localMember.maskedEmail})`
              : 'Google bulut oturumu aktif.'
            : 'Şu anda Misafir Deneme Modundasın.'}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
          <SettingToggleRow
            icon={<ShieldCheck size={18} style={{ color: 'var(--cyan-bright)' }} />}
            title="KVKK Anonim Yapay Zekâ Onayı"
            subtitle="Yapay zekâ isteklerine kimlik bilgisi asla eklenmez"
            checked={prefs.kvkkConsent}
            onChange={setKvkkConsent}
          />

          <button
            type="button"
            onClick={() => openAuthSheet(isSignedIn ? 'login' : 'register')}
            className="kokiz-btn kokiz-btn-outline"
            style={{ width: '100%' }}
          >
            {isSignedIn ? 'Hesap Bilgileri ve Güvenli Çıkış' : 'Üye Ol / Giriş Yap'}
          </button>

          <button
            type="button"
            onClick={() => openLegalDoc('cerez_tercihleri')}
            className="kokiz-btn kokiz-btn-outline"
            style={{ width: '100%' }}
          >
            Çerez ve Gizlilik Tercihlerini Yönet
          </button>

          <button
            type="button"
            onClick={resetGuestDemo}
            className="kokiz-btn kokiz-btn-outline"
            style={{
              width: '100%',
              borderColor: 'color-mix(in srgb, var(--amber) 45%, transparent)',
              color: 'var(--amber-bright)'
            }}
          >
            <RotateCcw size={16} />
            <span>Misafir Demo Verilerini Sıfırla</span>
          </button>

          <button
            type="button"
            onClick={resetToWelcome}
            className="kokiz-btn kokiz-btn-ghost"
            style={{ width: '100%' }}
          >
            Karşılama Turunu Tekrar Göster
          </button>
        </div>
      </div>

      {/* Optional Session Gemini API Key (Jury / Local Session Only) */}
      <div className="kokiz-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={17} style={{ color: 'var(--cyan-bright)' }} />
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
              İsteğe Bağlı Gemini API Anahtarı (Yerel Oturum)
            </div>
          </div>
          <AccentTag
            text={aiStatus.label}
            accentColor={aiStatus.hasLiveAi ? 'var(--success)' : 'var(--cyan-bright)'}
            containerColor={aiStatus.hasLiveAi ? 'var(--success-container)' : 'var(--cyan-container)'}
          />
        </div>

        <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 6, lineHeight: '18px' }}>
          Canlı sohbet, soru üretimi ve analiz çağrıları için VITE_GEMINI_API_KEY tanımlı olmalı ya da aşağıdan geçici oturum anahtarı girilmelidir (yalnızca bu tarayıcı sekmesindeki sessionStorage içinde tutulur). Anahtar boşsa veya hata oluşursa durum kodu ve hata mesajı doğrudan gösterilir.
        </p>

        {sessionKeyActive && (
          <div
            className="kokiz-surface-inner"
            style={{
              marginTop: 10,
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8
            }}
          >
            <span className="font-mono" style={{ fontSize: 12, color: 'var(--ink-primary)' }}>
              Aktif anahtar: {maskedSessionKey}
            </span>
            <button
              type="button"
              onClick={handleClearSessionKey}
              className="kokiz-btn kokiz-btn-ghost kokiz-btn-sm"
              style={{ color: 'var(--danger)' }}
              data-testid="clear_session_gemini_key"
            >
              Anahtarı Kaldır
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <input
              type={showSessionKey ? 'text' : 'password'}
              className="kokiz-input"
              style={{ paddingRight: 42 }}
              placeholder="İsteğe bağlı Gemini API anahtarı (AIza... veya AQ....)"
              value={sessionKeyInput}
              onChange={(e) => setSessionKeyInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              data-testid="session_gemini_key_input"
            />
            <button
              type="button"
              className="kokiz-icon-btn"
              onClick={() => setShowSessionKey((prev) => !prev)}
              aria-label={showSessionKey ? 'Anahtarı gizle' : 'Anahtarı göster'}
              style={{
                position: 'absolute',
                right: 4,
                top: '50%',
                transform: 'translateY(-50%)'
              }}
            >
              {showSessionKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveSessionKey}
            className="kokiz-btn kokiz-btn-outline"
            style={{ flexShrink: 0 }}
            data-testid="save_session_gemini_key"
          >
            Oturuma Kaydet
          </button>
        </div>
      </div>
    </div>
  );
};

const SettingToggleRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ icon, title, subtitle, checked, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
      {icon}
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-tertiary)' }}>{subtitle}</div>
      </div>
    </div>
    <KokizSwitch checked={checked} onChange={onChange} label={title} />
  </div>
);
