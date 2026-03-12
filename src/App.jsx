import { useState, useRef, useEffect, useCallback } from "react";

export default function App() {
  // ── AUTH & SUPABASE STATE ──────────────────────────────────────────────────
  const [authUser, setAuthUser] = useState(null);
  const [authSession, setAuthSession] = useState(null);
  const [sb, setSb] = useState(null);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const realtimeRef = useRef(null);

  // ── EXISTING APP STATE ─────────────────────────────────────────────────────
  const [patients, setPatients] = useState(initialPatients);
  const [selId, setSelId] = useState(initialPatients[0].id);
  const [tab, setTab] = useState("chart");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [noteTarget, setNoteTarget] = useState(null);
  const [settings, setSettings] = useState(defaultSettings);
  const [backupStatus, setBackupStatus] = useState(null);
  const [diagResults, setDiagResults] = useState(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");

  const T = THEMES[settings.theme];
  const pt = patients.find(p => p.id === selId) || patients[0];
  const updatePt = fn => setPatients(ps => ps.map(p => p.id === selId ? fn(p) : p));
  const setSetting = (k, v) => setSettings(s => ({ ...s, [k]: v }));
  const filtered = patients.filter(p => [p.name, p.mrn, p.provider || ""].join(" ").toLowerCase().includes(search.toLowerCase()));

  // Restore session from localStorage on mount
  useEffect(() => {
    const savedSession = localStorage.getItem("pulse_session");
    const sbUrl = localStorage.getItem("sb_url");
    const sbKey = localStorage.getItem("sb_key");
    if (savedSession && sbUrl && sbKey) {
      try {
        const session = JSON.parse(savedSession);
        const client = createSupabase(sbUrl, sbKey);
        client.getUser(session.access_token).then(({ user, error }) => {
          if (user && !error) {
            setAuthUser(user);
            setAuthSession(session);
            setSb(client);
          } else {
            localStorage.removeItem("pulse_session");
            setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
            setAuthSession({ access_token: "demo" });
          }
        });
      } catch {
        setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
        setAuthSession({ access_token: "demo" });
      }
    } else {
      setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
      setAuthSession({ access_token: "demo" });
    }
  }, []);

  const handleLogin = (user, session, client) => {
    localStorage.setItem("pulse_session", JSON.stringify(session));
    setAuthUser(user);
    setAuthSession(session);
    setSb(client);
  };

  const handleLogout = async () => {
    if (sb && authSession) await sb.signOut(authSession.access_token);
    localStorage.removeItem("pulse_session");
    setAuthUser(null); setAuthSession(null); setSb(null);
    setPatients(initialPatients); setSelId(initialPatients[0].id);
  };

  // ── SUPABASE: LOAD PATIENTS ON LOGIN ──────────────────────────────────────
  useEffect(() => {
    if (!sb || !authUser) return;
    setDbLoading(true);
    sb.from("patients").select().then(({ data, error }) => {
      setDbLoading(false);
      if (error) { setDbError("Could not load patients from database."); return; }
      if (data && data.length > 0) {
        const pts = data.map(row => ({ ...JSON.parse(row.data), id: row.id }));
        setPatients(pts);
        setSelId(pts[0].id);
      } else {
        initialPatients.forEach(p => savePatientToDB(sb, p));
      }
    });

    const ch = sb.channel("patients_realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "patients" }, () => {
        sb.from("patients").select().then(({ data }) => {
          if (data && data.length > 0) {
            setPatients(data.map(row => ({ ...JSON.parse(row.data), id: row.id })));
          }
        });
      }).subscribe();
    realtimeRef.current = ch;
    return () => { realtimeRef.current && realtimeRef.current.unsubscribe(); };
  }, [sb, authUser]);

  // ── SUPABASE: SAVE PATIENT ─────────────────────────────────────────────────
  const savePatientToDB = async (client, patient) => {
    const dbClient = client || sb;
    if (!dbClient) return;
    setSyncStatus("saving");
    const { id, ...rest } = patient;
    const row = { id: String(id), data: JSON.stringify(patient), updated_at: new Date().toISOString() };
    const { error } = await dbClient.from("patients").upsert(row, { onConflict: "id" });
    setSyncStatus(error ? "error" : "saved");
    setTimeout(() => setSyncStatus(null), 2000);
  };

  // Auto-save whenever patients state changes (debounced)
  const saveTimer = useRef(null);
  useEffect(() => {
    if (!sb || !authUser || dbLoading) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      patients.forEach(p => savePatientToDB(sb, p));
    }, 1200);
    return () => clearTimeout(saveTimer.current);
  }, [patients, sb, authUser]);

  // ── SHOW LOGIN if not authenticated ───────────────────────────────────────
  if (!authUser) {
    return <LoginScreen onLogin={handleLogin} T={THEMES[defaultSettings.theme]} />;
  }

  // DB loading overlay
  if (dbLoading) {
    return (
      <div style={{ minHeight: "100vh", background: THEMES[settings.theme].bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Sans', sans-serif" }}>
        <div style={{ textAlign: "center", color: THEMES[settings.theme].muted }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🫀</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: THEMES[settings.theme].text, marginBottom: 8 }}>Loading PulseEMR…</div>
          <div style={{ fontSize: 13 }}>Fetching patient data from database</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "'IBM Plex Sans','Segoe UI',sans-serif", background: T.bg, height: "100vh", color: T.text, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Topbar */}
      <TopBar 
        T={T} 
        settings={settings}
        setSetting={setSetting}
        syncStatus={syncStatus}
        authUser={authUser}
        setModal={setModal}
        handleLogout={handleLogout}
      />

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Sidebar */}
        <Sidebar 
          T={T}
          filtered={filtered}
          selId={selId}
          setSelId={setSelId}
          setTab={setTab}
          search={search}
          setSearch={setSearch}
          setModal={setModal}
        />

        {/* Main Content */}
        <MainContent 
          T={T}
          tab={tab}
          setTab={setTab}
          pt={pt}
          updatePt={updatePt}
          settings={settings}
          setModal={setModal}
          setNoteTarget={setNoteTarget}
          modal={modal}
          setSettingsTab={setSettingsTab}
          settingsTab={settingsTab}
          backupStatus={backupStatus}
          setBackupStatus={setBackupStatus}
          exportBackup={exportBackup}
          importBackup={importBackup}
          diagResults={diagResults}
          diagRunning={diagRunning}
          runDiagnostics={runDiagnostics}
          setSetting={setSetting}
          setPatients={setPatients}
          setSelId={setSelId}
          setNoteTarget={setNoteTarget}
        />
      </div>

      {/* Modals */}
      {modal === "settings" && <SettingsModal 
        T={T}
        settings={settings}
        setSetting={setSetting}
        setModal={setModal}
        settingsTab={settingsTab}
        setSettingsTab={setSettingsTab}
        authUser={authUser}
        backupStatus={backupStatus}
        setBackupStatus={setBackupStatus}
        exportBackup={exportBackup}
        importBackup={importBackup}
        diagResults={diagResults}
        diagRunning={diagRunning}
        runDiagnostics={runDiagnostics}
      />}
      
      {modal === "newPatient" && <NewPatientModal 
        T={T}
        setModal={setModal}
        setPatients={setPatients}
        setSelId={setSelId}
        setTab={setTab}
        settings={settings}
      />}
      
      {modal === "newOrder" && <OrdersModal 
        T={T}
        setModal={setModal}
        updatePt={updatePt}
      />}
      
      {(modal === "newNote" || modal === "editNote") && (
        <NoteModal 
          T={T}
          modal={modal}
          noteTarget={noteTarget}
          setModal={setModal}
          updatePt={updatePt}
          setNoteTarget={setNoteTarget}
          settings={settings}
          pt={pt}
        />
      )}
      
      {modal === "newLab" && <LabModal 
        T={T}
        setModal={setModal}
        updatePt={updatePt}
      />}
      
      {modal === "viewNote" && noteTarget && (
        <ViewNoteModal 
          T={T}
          noteTarget={noteTarget}
          setModal={setModal}
          setNoteTarget={setNoteTarget}
          updatePt={updatePt}
          setModalEdit={() => setModal("editNote")}
        />
      )}

      <GlobalStyles T={T} />
    </div>
  );
}