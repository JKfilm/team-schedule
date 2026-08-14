"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { signInWithDingTalk, type AppUser } from "./dingtalk-auth";
import { exportPrintPdf, exportPrintPdfMulti, exportXlsx, exportWorkbook, type Cell, type SheetSpec } from "./lib/export";

type View = "today" | "projects" | "shooting-report" | "editing-report" | "weekly" | "mine" | "people";
type Project = { id?: number; date: string; time: string; title: string; type: string; status: string; crew: string[]; assignments?: Record<string, string[]> };
type Personnel = { id: number; name: string; group: string; level: string; restDay: string; status: string };
type PersonalReport = { id?: number; userId: string; date: string; period: "上午" | "下午"; content: string; updatedAt?: string };

const defaultProjects: Project[] = [
  { date: "2026-08-12", time: "全天", title: "金陵 STYLE 七夕品牌短片", type: "品牌部", status: "已确定", crew: ["胡丹", "闫雪飞", "高志远"] },
  { date: "2026-08-13", time: "下午", title: "中堃地产·门东 villa 艺术展", type: "商业", status: "已确定", crew: ["施忆涵", "马盼盼"] },
  { date: "2026-08-14", time: "上午", title: "薇阁双机位样片", type: "公共项目", status: "待定", crew: ["孟强"] },
];

const nav: { id: View; label: string; hint: string }[] = [
  { id: "projects", label: "项目总表", hint: "登记与确定" },
  { id: "shooting-report", label: "拍摄组早报", hint: "工作与工时" },
  { id: "editing-report", label: "剪辑组早报", hint: "工作与工时" },
  { id: "weekly", label: "周报", hint: "按周工时" },
  { id: "today", label: "档期看板", hint: "团队管理驾驶舱" },
  { id: "mine", label: "我的早报", hint: "补充空闲时间" },
  { id: "people", label: "人员池", hint: "人员与公休" },
];

// 角色 → 可见页面（导航按此过滤）
const roleViews: Record<string, string[]> = {
  admin: ["projects", "shooting-report", "editing-report", "weekly", "today", "mine", "people"],
  shoot: ["projects", "mine"],
  edit: ["projects", "mine"],
  market: ["projects", "shooting-report", "editing-report"],
};

const projectRoles = ["编导", "摄影指导", "副机", "游机", "剪辑师", "随岗"];
const projectTypes = ["婚礼当天", "短视频", "商业", "品牌部", "运营部", "中台-公共项目", "中台-其他", "提前出发", "踩点", "见面沟通", "成片剪辑", "培训", "提前外景", "大会", "KIDS", "回程", "MV"];
const projectTypeClasses: Record<string, string> = {
  "婚礼当天": "type-wedding", "婚礼拍摄": "type-wedding", "见面沟通": "type-meeting",
  "短视频": "type-video", "MV": "type-mv", "商业": "type-commercial", "品牌部": "type-brand",
  "运营部": "type-operations", "中台-公共项目": "type-platform", "公共项目": "type-platform", "中台-其他": "type-neutral",
  "提前出发": "type-departure", "踩点": "type-scout", "提前外景": "type-location", "成片剪辑": "type-post",
  "培训": "type-training", "大会": "type-event", "KIDS": "type-kids", "回程": "type-return",
};
const projectTypeClass = (type: string) => projectTypeClasses[type] || "type-neutral";
const formatDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
type TestUser = { id: string; name: string; role: string; isAdmin: boolean; category: "admin" | "shoot" | "edit" | "market" };
const testUsers: TestUser[] = [
  { id: "admin", name: "朱才华", role: "总管理员", isAdmin: true, category: "admin" },
  { id: "shooter", name: "高志远", role: "拍摄组", isAdmin: false, category: "shoot" },
  { id: "editor", name: "许鸣雨", role: "剪辑组", isAdmin: false, category: "edit" },
  { id: "market", name: "市场部", role: "市场部", isAdmin: false, category: "market" },
];

export default function Home() {
  const [view, setView] = useState<View>("projects");
  const [projectPeriod, setProjectPeriod] = useState(() => { const today = new Date(); return { year: today.getFullYear(), month: today.getMonth() + 1 }; });
  const [conflict, setConflict] = useState(false);
  const [conflictDetails, setConflictDetails] = useState<{ name: string; note: string; state: string }[]>([]);
  const [resolved, setResolved] = useState(false);
  const [toast, setToast] = useState("");
  const [projectItems, setProjectItems] = useState<Project[]>(defaultProjects);
  const [personalReports, setPersonalReports] = useState<PersonalReport[]>([]);
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [personnelOrder, setPersonnelOrder] = useState<Record<string, string[]>>({});
  const [syncState, setSyncState] = useState<"loading" | "online" | "offline">("loading");
  const [addingProject, setAddingProject] = useState(false);
  const [editingProjectIndex, setEditingProjectIndex] = useState<number | null>(null);
  const [assignmentIndex, setAssignmentIndex] = useState<number | null>(null);
  const [selectedCrew, setSelectedCrew] = useState<string[]>([]);
  const [selectedAssignments, setSelectedAssignments] = useState<Record<string, string[]>>({});
  const [activeRole, setActiveRole] = useState("编导");
  const [newProject, setNewProject] = useState<Project>({ date: "2026-08-12", time: "全天", title: "", type: "婚礼当天", status: "待定", crew: [] });
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authState, setAuthState] = useState<"checking" | "dingtalk" | "preview" | "error">("checking");
  const [testUserId, setTestUserId] = useState("dispatcher");
  const [testCenterOpen, setTestCenterOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const testUser = testUsers.find((user) => user.id === testUserId) || testUsers[0];
  const displayName = appUser?.name || testUser.name;
  const isAdmin = appUser ? appUser.name === "朱才华" : testUser.isAdmin;
  const isMarket = appUser ? appUser.name === "市场部" : testUser.category === "market";
  const canEditProjects = isAdmin || isMarket;
  const currentCategory = appUser
    ? (appUser.name === "朱才华" ? "admin" : (() => { const p = personnel.find((x) => x.name === appUser.name); return p?.group === "拍摄组" ? "shoot" : p?.group === "剪辑组" ? "edit" : "market"; })())
    : testUser.category;
  const visibleNav = nav.filter((item) => roleViews[currentCategory].includes(item.id));

  useEffect(() => {
    fetch("/api/projects").then((response) => {
      if (!response.ok) throw new Error("sync failed");
      return response.json() as Promise<{ projects: Project[] }>;
    }).then((data) => { setProjectItems(data.projects); setSyncState("online"); }).catch(() => setSyncState("offline"));
  }, []);

  useEffect(() => {
    fetch("/api/personnel").then((response) => response.ok ? response.json() : Promise.reject()).then((data: { personnel: Personnel[] }) => setPersonnel(data.personnel)).catch(() => setPersonnel([]));
  }, []);

  useEffect(() => {
    fetch("/api/personal-reports").then((response) => response.ok ? response.json() : Promise.reject()).then((data: { reports: PersonalReport[] }) => setPersonalReports(data.reports)).catch(() => setPersonalReports([]));
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("schedule-personnel-order") || "{}") as Record<string, string[]>;
      const legacyShootingOrder = JSON.parse(window.localStorage.getItem("schedule-member-order-拍摄组") || "[]") as string[];
      const next = saved && typeof saved === "object" ? saved : {};
      if (!next.拍摄组 && Array.isArray(legacyShootingOrder) && legacyShootingOrder.length) next.拍摄组 = legacyShootingOrder;
      setPersonnelOrder(next);
    } catch {
      setPersonnelOrder({});
    }
  }, []);

  useEffect(() => {
    signInWithDingTalk()
      .then((user) => {
        setAppUser(user);
        setAuthState(user ? "dingtalk" : "preview");
      })
      .catch(() => setAuthState("error"));
  }, []);

  function flash(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }

  async function savePersonalReport(report: PersonalReport) {
    const response = await fetch("/api/personal-reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) });
    if (!response.ok) { flash("个人工作保存失败，请稍后重试"); return false; }
    const data = await response.json() as { report?: PersonalReport; deleted?: boolean };
    setPersonalReports((items) => {
      const others = items.filter((item) => !(item.userId === report.userId && item.date === report.date && item.period === report.period));
      return data.report ? [...others, data.report] : others;
    });
    flash(report.content.trim() ? "个人工作已保存，并同步到组别早报" : "个人工作已删除");
    return true;
  }

  function updatePersonnelOrder(group: string, names: string[]) {
    const next = { ...personnelOrder, [group]: names };
    setPersonnelOrder(next);
    window.localStorage.setItem("schedule-personnel-order", JSON.stringify(next));
  }

  function openNewProject(date?: string) {
    const periodStart = new Date(projectPeriod.year, projectPeriod.month - 2, 26, 12);
    const periodEnd = new Date(projectPeriod.year, projectPeriod.month - 1, 25, 12);
    const today = new Date();
    const selectedDate = date || (today >= periodStart && today <= periodEnd ? formatDateKey(today) : formatDateKey(periodStart));
    setEditingProjectIndex(null);
    setNewProject({ date: selectedDate, time: "全天", title: "", type: "婚礼当天", status: "待定", crew: [] });
    setAddingProject(true);
  }

  function openProjectEditor(index: number) {
    if (!canEditProjects) return flash("只有管理员可以编辑拍摄项目");
    setEditingProjectIndex(index);
    const project = projectItems[index];
    const normalizedType = project.type === "婚礼拍摄" ? "婚礼当天" : project.type === "公共项目" ? "中台-公共项目" : project.type;
    setNewProject({ ...project, type: normalizedType });
    setAddingProject(true);
  }

  function title() {
    return nav.find((item) => item.id === view)?.label;
  }

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditProjects) return flash("普通成员不能新建拍摄项目");
    const cleanTitle = newProject.title.trim();
    if (!cleanTitle) return;
    const draft = { ...newProject, title: cleanTitle };
    if (editingProjectIndex !== null) {
      try {
        const response = await fetch("/api/projects", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
        if (!response.ok) throw new Error("update failed");
        const data = await response.json() as { project: Project };
        setProjectItems((items) => items.map((project, index) => index === editingProjectIndex ? data.project : project));
        setSyncState("online");
        flash("项目信息已更新，相关早报已同步");
      } catch {
        setSyncState("offline");
        flash("项目信息保存失败，请稍后重试");
        return;
      }
      setAddingProject(false);
      setEditingProjectIndex(null);
      return;
    }
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      if (!response.ok) throw new Error("create failed");
      const data = await response.json() as { project: Project };
      setProjectItems([data.project, ...projectItems]);
      setSyncState("online");
    } catch {
      setProjectItems([draft, ...projectItems]);
      setSyncState("offline");
      flash("当前为离线演示，项目仅在本页临时生效");
    }
    setAddingProject(false);
    setView("projects");
    setNewProject({ date: "2026-08-12", time: "全天", title: "", type: "婚礼当天", status: "待定", crew: [] });
    if (syncState !== "offline") flash("拍摄项目已新建，测试成员已同步可见");
  }

  async function quickUpdateProject(index: number, changes: Partial<Pick<Project, "time" | "status">>) {
    if (!canEditProjects) return flash("只有管理员可以编辑拍摄项目");
    const previous = projectItems[index];
    const draft = { ...previous, ...changes };
    setProjectItems((items) => items.map((project, itemIndex) => itemIndex === index ? draft : project));
    if (!draft.id) {
      flash(changes.time ? "拍摄时间已更新" : "项目状态已更新");
      return;
    }
    try {
      const response = await fetch("/api/projects", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      if (!response.ok) throw new Error("update failed");
      const data = await response.json() as { project: Project };
      setProjectItems((items) => items.map((project, itemIndex) => itemIndex === index ? data.project : project));
      setSyncState("online");
      flash(changes.time ? "拍摄时间已更新，相关早报已同步" : "项目状态已更新");
    } catch {
      setProjectItems((items) => items.map((project, itemIndex) => itemIndex === index ? previous : project));
      setSyncState("offline");
      flash("更新失败，请稍后重试");
    }
  }

  function openAssignment(index: number, role = "编导") {
    if (!canEditProjects) return flash("只有管理员可以安排拍摄人员");
    setAssignmentIndex(index);
    setSelectedCrew(projectItems[index].crew);
    setSelectedAssignments(projectItems[index].assignments || {});
    setActiveRole(role);
  }

  function toggleCrew(name: string) {
    setSelectedAssignments((current) => {
      const roleNames = current[activeRole] || [];
      const next = { ...current, [activeRole]: roleNames.includes(name) ? roleNames.filter((item) => item !== name) : [...roleNames, name] };
      setSelectedCrew([...new Set(Object.values(next).flat())]);
      return next;
    });
  }

  async function persistAssignment(index: number, crew: string[], assignments: Record<string, string[]>) {
    const project = projectItems[index];
    if (!project.id) return;
    try {
      const response = await fetch("/api/projects", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: project.id, crew, assignments }) });
      if (!response.ok) throw new Error("save failed");
      setSyncState("online");
    } catch { setSyncState("offline"); flash("网络异常，人员安排暂未同步"); }
  }

  function saveAssignment() {
    if (assignmentIndex === null) return;
    const conflicts = selectedCrew
      .map((name) => ({ name, ...availabilityFor(name) }))
      .filter((entry) => entry.state === "personal" || entry.state === "busy");
    if (conflicts.length) {
      setConflictDetails(conflicts.map((entry) => ({ name: entry.name, note: entry.note, state: entry.state })));
      setConflict(true);
      return;
    }
    const next = [...projectItems];
    next[assignmentIndex] = { ...next[assignmentIndex], crew: selectedCrew, assignments: selectedAssignments };
    setProjectItems(next);
    void persistAssignment(assignmentIndex, selectedCrew, selectedAssignments);
    setAssignmentIndex(null);
    flash("人员安排已保存，拍摄任务已写入相关早报");
  }

  function confirmConflict() {
    if (assignmentIndex !== null) {
      const next = [...projectItems];
      next[assignmentIndex] = { ...next[assignmentIndex], crew: selectedCrew, assignments: selectedAssignments };
      setProjectItems(next);
      void persistAssignment(assignmentIndex, selectedCrew, selectedAssignments);
    }
    setConflict(false);
    setConflictDetails([]);
    setResolved(true);
    setAssignmentIndex(null);
    flash("已确认安排并通知有冲突的同事");
  }

  function personnelForAssignment() {
    const groups = ["拍摄组", "剪辑组", "轮岗"];
    return personnel
      .filter((person) => person.status === "在职")
      .map((person, sourceIndex) => ({ person, sourceIndex }))
      .sort((a, b) => {
        const groupDifference = groups.indexOf(a.person.group) - groups.indexOf(b.person.group);
        if (groupDifference) return groupDifference;
        const order = personnelOrder[a.person.group] || [];
        const aIndex = order.indexOf(a.person.name);
        const bIndex = order.indexOf(b.person.name);
        const normalizedA = aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex;
        const normalizedB = bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex;
        return normalizedA - normalizedB || a.sourceIndex - b.sourceIndex;
      })
      .map(({ person }) => person);
  }

  function availabilityFor(name: string) {
    if (assignmentIndex === null) return { state: "free", label: "可安排", note: "当前可用" };
    const project = projectItems[assignmentIndex];
    const person = personnel.find((item) => item.name === name);
    const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][new Date(`${project.date}T12:00:00`).getDay()];
    const busyProject = projectItems.find((item, index) => index !== assignmentIndex && item.date === project.date && item.crew.includes(name) && (item.time === "全天" || project.time === "全天" || item.time === project.time));
    if (busyProject) return { state: "busy", label: "已有拍摄", note: busyProject.title };
    if (person?.restDay.includes(weekday.slice(1))) return { state: "personal", label: "需确认", note: `固定公休：${person.restDay}` };
    return { state: "free", label: "可安排", note: `${project.time}空闲` };
  }

  async function deleteProject(index: number) {
    if (!canEditProjects) return flash("只有管理员可以删除拍摄项目");
    const project = projectItems[index];
    if (!window.confirm(`确认删除“${project.title}”？删除后将同步从档期和相关早报中移除。`)) return;
    if (project.id) {
      try {
        const response = await fetch("/api/projects", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: project.id }) });
        if (!response.ok) throw new Error("delete failed");
        setSyncState("online");
      } catch {
        flash("删除失败，请稍后重试");
        return;
      }
    }
    setProjectItems((items) => items.filter((_, itemIndex) => itemIndex !== index));
    flash("场次已删除，档期和早报已同步更新");
  }

  async function resetTestData() {
    if (!isAdmin || !window.confirm("确认恢复为初始测试数据？新建的测试项目将被清除。")) return;
    setResetting(true);
    try {
      const response = await fetch("/api/projects?reset=1", { method: "DELETE" });
      if (!response.ok) throw new Error("reset failed");
      const data = await response.json() as { projects: Project[] };
      setProjectItems(data.projects);
      setResolved(false);
      setSyncState("online");
      flash("测试数据已恢复为初始状态");
    } catch { flash("测试数据恢复失败，请稍后重试"); }
    finally { setResetting(false); }
  }

  function openProjectsAt(date?: string) {
    if (date) {
      const target = new Date(`${date}T12:00:00`);
      const rawMonth = target.getDate() >= 26 ? target.getMonth() + 2 : target.getMonth() + 1;
      setProjectPeriod({ year: rawMonth === 13 ? target.getFullYear() + 1 : target.getFullYear(), month: rawMonth === 13 ? 1 : rawMonth });
    }
    setView("projects");
    if (date) window.setTimeout(() => { window.location.hash = `day-${date}`; document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }, 80);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">D</span><div><strong>档期管理与看板</strong><small>团队拍摄调度</small></div></div>
        <nav>{visibleNav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><span>{item.label}</span><small>{item.hint}</small></button>)}</nav>
        <div className="side-card"><span className="live-dot" /> 内部测试版<small>{syncState === "online" ? "共享测试数据已连接" : syncState === "loading" ? "正在连接测试数据" : "离线演示状态"}</small></div>
        <button className="profile" onClick={() => setTestCenterOpen(true)}><span className="avatar">{displayName.slice(-1)}</span><div><b>{displayName}</b><small>{authState === "dingtalk" ? "钉钉账号已连接" : `${testUser.role} · 测试身份`}</small></div><span>⌄</span></button>
      </aside>

      <section className={`workspace${view === "projects" ? " projects-workspace" : ""}`}>
        <div className={`test-banner ${syncState}`}><b>{authState === "dingtalk" ? "钉钉工作台版" : "验收测试版"}</b><span>{syncState === "online" ? "共享测试数据已连接，刷新页面后仍会保留" : syncState === "loading" ? "正在连接共享测试数据…" : "共享数据暂未连接，当前操作仅供演示"}</span><button onClick={() => setTestCenterOpen(true)}>切换身份与测试工具</button></div>
        <header><div><p className="eyebrow">2026 年 8 月 12 日 · 周三 · 当前身份：{displayName}（{isAdmin ? "管理员" : testUser.role}）</p>{view !== "mine" && <h1>{title()}</h1>}</div><div className="header-actions"><button className="icon-btn" aria-label="通知">●<i>3</i></button>{canEditProjects && view === "projects" && <button className="primary" onClick={() => openNewProject()}>+  新建项目</button>}</div></header>

        {view === "shooting-report" && <GroupReportView group="拍摄组" projects={projectItems} personalReports={personalReports} personnel={personnel} personnelOrder={personnelOrder} period={projectPeriod} onPeriodChange={(year, month) => setProjectPeriod({ year, month })} />}
        {view === "editing-report" && <GroupReportView group="剪辑组" projects={projectItems} personalReports={personalReports} personnel={personnel} personnelOrder={personnelOrder} period={projectPeriod} onPeriodChange={(year, month) => setProjectPeriod({ year, month })} />}

        {view === "weekly" && <WeekReportView projects={projectItems} personalReports={personalReports} personnel={personnel} personnelOrder={personnelOrder} />}
        {view === "today" && <DashboardView projects={projectItems} personnel={personnel} isAdmin={isAdmin} displayName={displayName} onEditProject={openProjectEditor} onOpenProjects={openProjectsAt} />}
        {view === "projects" && <ProjectsView projects={projectItems} isAdmin={canEditProjects} period={projectPeriod} onPeriodChange={(year, month) => setProjectPeriod({ year, month })} onAdd={openNewProject} onEdit={openProjectEditor} onQuickUpdate={quickUpdateProject} onAssign={openAssignment} onDelete={deleteProject} />}
        {view === "mine" && <MineView name={displayName} projects={projectItems} reports={personalReports} period={projectPeriod} onPeriodChange={(year, month) => setProjectPeriod({ year, month })} onSave={savePersonalReport} />}
        {view === "people" && <PersonnelView personnel={personnel} isAdmin={isAdmin} personnelOrder={personnelOrder} onOrderChange={updatePersonnelOrder} />}
      </section>

      {testCenterOpen && <div className="modal-backdrop" onMouseDown={() => setTestCenterOpen(false)}><section className="modal test-center" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={() => setTestCenterOpen(false)}>×</button><p className="eyebrow">验收测试工具</p><h2>模拟不同成员使用</h2><p className="modal-copy">测试身份仅用于验收，不会替代正式上线后的钉钉账号。所有测试者共享项目数据。</p><div className="test-user-grid">{testUsers.map((user) => <button key={user.id} className={testUserId === user.id ? "selected" : ""} onClick={() => { setTestUserId(user.id); setView(roleViews[user.category][0] as View); }} disabled={authState === "dingtalk"}><b>{user.name}</b><span>{user.role}</span><em>{user.category === "admin" ? "可登记项目与排人" : user.category === "market" ? "可编辑项目总表与查看分组早报" : "仅填写自己的早报"}</em></button>)}</div><div className="test-actions"><div><b>测试数据管理</b><span>恢复后重新载入8月拍摄安排表中的全部项目。</span></div><button onClick={resetTestData} disabled={!isAdmin || resetting}>{resetting ? "正在恢复…" : "恢复8月导入数据"}</button></div><div className="modal-actions"><button className="primary" onClick={() => setTestCenterOpen(false)}>开始测试</button></div></section></div>}

      {addingProject && <div className="modal-backdrop" onMouseDown={() => { setAddingProject(false); setEditingProjectIndex(null); }}><section className="modal project-modal" onMouseDown={(e) => e.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={() => { setAddingProject(false); setEditingProjectIndex(null); }}>×</button><p className="eyebrow">拍摄项目</p><h2>{editingProjectIndex === null ? "新建拍摄项目" : "编辑拍摄项目"}</h2><p className="modal-copy">{editingProjectIndex === null ? "先登记基本信息，创建后再安排编导、摄影指导、副机等岗位。" : "修改后会同步更新项目总表和相关人员早报。"}</p><form className="project-form" onSubmit={createProject}><label className="wide"><span>项目名称 *</span><input autoFocus required value={newProject.title} onChange={(e) => setNewProject({ ...newProject, title: e.target.value })} placeholder="例：丽思卡尔顿婚礼拍摄" /></label><label><span>拍摄日期 *</span><input type="date" required value={newProject.date} onChange={(e) => setNewProject({ ...newProject, date: e.target.value })} /></label><label><span>时间段 *</span><select value={newProject.time} onChange={(e) => setNewProject({ ...newProject, time: e.target.value })}><option>上午</option><option>下午</option><option>全天</option></select></label><label><span>项目类型</span><select value={newProject.type} onChange={(e) => setNewProject({ ...newProject, type: e.target.value })}>{projectTypes.map((type) => <option key={type}>{type}</option>)}</select></label><label><span>项目状态</span><select value={newProject.status} onChange={(e) => setNewProject({ ...newProject, status: e.target.value })}><option>待定</option><option>已确定</option></select></label><label className="wide"><span>项目备注</span><textarea placeholder="机位要求、快剪、提前外景、出发时间等" /></label><div className="form-note wide"><b>{editingProjectIndex === null ? "下一步：安排人员" : "同步更新"}</b><span>{editingProjectIndex === null ? "创建后项目会立即出现在项目总表中，但在安排拍摄人员前不会写入个人早报。" : "已安排人员会保留；日期、时间或项目名称修改后，相关早报同步更新。"}</span></div><div className="modal-actions wide"><button type="button" onClick={() => { setAddingProject(false); setEditingProjectIndex(null); }}>取消</button><button className="primary" type="submit">{editingProjectIndex === null ? "创建项目" : "保存修改"}</button></div></form></section></div>}

      {assignmentIndex !== null && <div className="modal-backdrop" onMouseDown={() => setAssignmentIndex(null)}><section className="modal assignment-modal" onMouseDown={(e) => e.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={() => setAssignmentIndex(null)}>×</button><p className="eyebrow">人员安排</p><h2>{projectItems[assignmentIndex].title}</h2><p className="modal-copy">{projectItems[assignmentIndex].date}·{projectItems[assignmentIndex].time} · 已选 {selectedCrew.length} 人</p><div className="role-tabs">{projectRoles.map((role) => { const count = (selectedAssignments[role] || []).length; return <button key={role} className={activeRole === role ? "active" : ""} onClick={() => setActiveRole(role)}><span>{role}</span>{count > 0 && <b>{count}</b>}</button>; })}</div><div className="availability-legend"><span><i className="free-dot" />可直接安排</span><span><i className="personal-dot" />固定公休，需确认</span><span><i className="blocked-dot" />已有拍摄</span></div><div className="candidate-list">{personnelForAssignment().map((person) => { const availability = availabilityFor(person.name); const checked = (selectedAssignments[activeRole] || []).includes(person.name); return <button key={person.id} className={`${availability.state} ${checked ? "chosen" : ""}`} onClick={() => toggleCrew(person.name)}><span className="candidate-main"><b>{person.name}</b><small>{person.group} · {person.level || "未定级"}</small></span><span className="availability"><b>{availability.label}</b><small>{availability.note}</small></span><span className="checkmark">{checked ? "✓" : ""}</span></button>; })}</div><div className="role-policy">候选名单已与人员池同步 · 当前正在安排：{activeRole}</div>{selectedCrew.some((name) => ["busy", "personal"].includes(availabilityFor(name).state)) && (<div className="assignment-warning">⚠ 已选人员中存在时段冲突（已有其他拍摄 / 固定公休），确认时将弹出提醒确认。</div>)}<div className="assignment-foot"><span>已选：{selectedCrew.length ? selectedCrew.join("、") : "暂未选择"}</span><div><button onClick={() => setAssignmentIndex(null)}>取消</button><button className="primary" onClick={saveAssignment}>确认人员安排</button></div></div></section></div>}

      {conflict && (
        <div className="modal-backdrop" onMouseDown={() => setConflict(false)}>
          <section className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setConflict(false)}>×</button>
            <span className="warning-icon">!</span>
            <p className="eyebrow danger">发现档期冲突</p>
            <h2>{conflictDetails.some((detail) => detail.state === "busy") ? "已选人员在该时段已有其他拍摄安排" : "已选人员在该时段处于固定公休"}</h2>
            <p className="modal-copy">确认安排后，拍摄任务仍会写入相关同事的组别早报。请确认是否仍要重复安排同一人。</p>
            <div className="conflict-compare">
              <div><small>拟安排的拍摄</small><b>{assignmentIndex !== null ? projectItems[assignmentIndex].title : "拍摄项目"}</b><span>项目拍摄任务</span></div>
              <div className="existing"><small>冲突成员与原因</small>{conflictDetails.length ? conflictDetails.map((detail) => <b key={detail.name}>{detail.name}：{detail.note}</b>) : <b>暂无</b>}<span>由管理员确认后仍可安排</span></div>
            </div>
            <div className="modal-actions"><button onClick={() => setConflict(false)}>取消安排</button><button onClick={() => setConflict(false)}>更换拍摄人员</button><button className="danger-button" onClick={confirmConflict}>确认安排并通知</button></div>
          </section>
        </div>
      )}
      {toast && <div className="toast">✓ {toast}</div>}
    </main>
  );
}

function assignmentsFor(project: Project, name: string) {
  const roles = Object.entries(project.assignments || {}).filter(([, names]) => names.includes(name)).map(([role]) => role);
  if (!roles.length && project.crew.includes(name)) roles.push("拍摄");
  return roles;
}

function roleTone(label: string) {
  if (label === "编导") return "director";
  if (label === "摄影指导") return "dop";
  if (label === "副机") return "second-camera";
  if (label === "游机") return "roaming-camera";
  if (["随岗", "助理"].includes(label)) return "assistant-role";
  if (["编导对接", "摄影指导对接", "踩点", "婚礼沟通"].includes(label)) return "coordination";
  if (["成片剪辑", "剪辑师", "培训"].includes(label)) return "post";
  if (["提前出发"].includes(label)) return "travel";
  if (["回程"].includes(label)) return "return";
  if (["拍摄休息", "公休", "事假"].includes(label)) return "leave";
  if (["周会"].includes(label)) return "meeting";
  if (["其他"].includes(label)) return "other";
  return "shooting";
}

function GroupReportView({ group, projects, personalReports, personnel, personnelOrder, period, onPeriodChange }: { group: "拍摄组" | "剪辑组"; projects: Project[]; personalReports: PersonalReport[]; personnel: Personnel[]; personnelOrder: Record<string, string[]>; period: { year: number; month: number }; onPeriodChange: (year: number, month: number) => void }) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const periodStart = new Date(period.year, period.month - 2, 26, 12);
  const periodEnd = new Date(period.year, period.month - 1, 25, 12);
  const dates: Date[] = [];
  for (let date = new Date(periodStart); date <= periodEnd; date.setDate(date.getDate() + 1)) dates.push(new Date(date));
  const movePeriod = (offset: number) => { const next = new Date(period.year, period.month - 1 + offset, 1, 12); onPeriodChange(next.getFullYear(), next.getMonth() + 1); };
  const returnToCurrentPeriod = () => { const today = new Date(); onPeriodChange(today.getFullYear(), today.getMonth() + 1); };
  const availableMembers = personnel.filter((person) => person.group === group && person.status === "在职");
  const memberOrder = personnelOrder[group] || [];
  const members = [...availableMembers].sort((a, b) => {
    const aIndex = memberOrder.indexOf(a.name);
    const bIndex = memberOrder.indexOf(b.name);
    return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
  });
  const tasksFor = (name: string, date: Date) => projects.filter((project) => project.date === formatDateKey(date) && project.crew.includes(name));
  const personalFor = (name: string, date: Date) => personalReports.filter((report) => report.userId === name && report.date === formatDateKey(date));
  const hoursFor = (tasks: Project[], reports: PersonalReport[] = []) => Math.min(8, tasks.reduce((total, project) => total + (project.time === "全天" ? 8 : 4), 0) + reports.length * 4);
  const periodFor = (tasks: Project[], reports: PersonalReport[] = []) => {
    const periods = new Set([...tasks.map((project) => project.time), ...reports.map((report) => report.period)]);
    if (periods.has("全天") || (periods.has("上午") && periods.has("下午"))) return "全天";
    if (periods.has("上午")) return "上午";
    if (periods.has("下午")) return "下午";
    return "";
  };
  const totalHours = (name: string) => dates.reduce((total, date) => total + hoursFor(tasksFor(name, date), personalFor(name, date)), 0);
  const workDays = (name: string) => dates.filter((date) => tasksFor(name, date).length > 0 || personalFor(name, date).length > 0).length;
  const longestStreak = (name: string) => dates.reduce((result, date) => { const next = tasksFor(name, date).length || personalFor(name, date).length ? result.current + 1 : 0; return { current: next, max: Math.max(result.max, next) }; }, { current: 0, max: 0 }).max;
  const loadFor = (name: string) => { const hours = totalHours(name); const streak = longestStreak(name); return hours >= 120 || streak >= 6 ? "高负荷" : hours >= 80 || streak >= 4 ? "需关注" : "正常"; };
  const groupHours = members.reduce((total, person) => total + totalHours(person.name), 0);
  const highLoadCount = members.filter((person) => loadFor(person.name) === "高负荷").length;
  const [exportOpen, setExportOpen] = useState(false);
  const groupExportHeader = ["日期", "星期", "姓名", "岗位", "工作内容"];
  const groupExportRows = (): Cell[][] => {
    const rows: Cell[][] = [];
    for (const date of dates) {
      const weekday = weekdays[date.getDay()];
      const dateLabel = `${date.getMonth() + 1}月${date.getDate()}日`;
      for (const slot of ["上午", "下午"] as const) {
        for (const person of members) {
          const tasks = tasksFor(person.name, date).filter((project) => !slot || project.time === slot || (slot === "上午" && project.time === "全天"));
          const personal = personalFor(person.name, date).filter((report) => !slot || report.period === slot);
          if (!tasks.length && !personal.length) continue;
          const roles = [...new Set([...tasks.flatMap((project) => assignmentsFor(project, person.name)), ...(personal.length ? ["其他"] : [])])];
          const contents = [...tasks.map((project) => project.title), ...personal.map((report) => `${report.period}：${report.content}`)];
          rows.push([dateLabel, weekday, person.name, roles.join("/"), contents.join("；")]);
        }
      }
    }
    return rows;
  };
  const groupExportTitleLines = [
    `${period.year}年${period.month}月 · ${group}工作看盘`,
    `核算周期：${periodStart.getFullYear()}年${periodStart.getMonth() + 1}月26日—${periodEnd.getFullYear()}年${periodEnd.getMonth() + 1}月25日`,
  ];
  const handleExportExcel = () => exportXlsx(`档期早报_${group}_${period.year}${String(period.month).padStart(2, "0")}.xlsx`, groupExportTitleLines, groupExportHeader, groupExportRows(), `${group}工作看盘`);
  const handleExportPdf = () => exportPrintPdf(`${period.year}年${period.month}月 · ${group}工作看盘`, `核算周期：${periodStart.getFullYear()}年${periodStart.getMonth() + 1}月26日—${periodEnd.getFullYear()}年${periodEnd.getMonth() + 1}月25日 · 共 ${members.length} 人`, groupExportHeader, groupExportRows());
  const reportCells = (person: Personnel, date: Date, slot: "上午" | "下午" | null = null) => {
    const tasks = tasksFor(person.name, date).filter((project) => !slot || project.time === slot || (slot === "上午" && project.time === "全天"));
    const personal = personalFor(person.name, date).filter((report) => !slot || report.period === slot);
    const workPeriod = periodFor(tasks, personal);
    const roles = [...new Set(tasks.flatMap((project) => assignmentsFor(project, person.name)))];
    if (personal.length) roles.push("其他");
    const contents = [...tasks.map((project) => project.title), ...personal.map((report) => `${report.period}：${report.content}`)];
    return <Fragment key={`${person.id}-${slot || "day"}`}><td className="duration-col">{workPeriod}</td><td className="role-col">{roles.length ? <div className="role-tags">{[...new Set(roles)].map((role) => <span className={`role-tag ${roleTone(role)}`} key={role}>{role}</span>)}</div> : ""}</td><td className="content-col">{contents.join("；")}</td></Fragment>;
  };
  return <>
    <section className="report-overview">
      <article><small>团队人数</small><strong>{members.length}</strong><span>人</span></article>
      <article><small>周期总工时</small><strong>{groupHours}</strong><span>小时</span></article>
      <article><small>人均工时</small><strong>{members.length ? Math.round(groupHours / members.length) : 0}</strong><span>小时</span></article>
      <article className={highLoadCount ? "load-warning" : ""}><small>高负荷人员</small><strong>{highLoadCount}</strong><span>人</span></article>
    </section>
    <section className={`panel simple-panel group-report-panel ${group === "拍摄组" || group === "剪辑组" ? "is-shooting" : ""}`}>
      <div className="panel-head report-period-head"><div><h2>{period.year}年{period.month}月 · {group}工作看盘</h2><p>核算周期：{periodStart.getFullYear()}年{periodStart.getMonth() + 1}月26日—{periodEnd.getFullYear()}年{periodEnd.getMonth() + 1}月25日 · 人员顺序与人员池同步</p></div><div className="report-head-actions"><div className="period-controls"><button type="button" aria-label="上一个月" onClick={() => movePeriod(-1)}>‹</button><select aria-label="选择年份" value={period.year} onChange={(event) => onPeriodChange(Number(event.target.value), period.month)}>{Array.from({ length: 12 }, (_, index) => 2024 + index).map((year) => <option key={year} value={year}>{year}年</option>)}</select><select aria-label="选择月份" value={period.month} onChange={(event) => onPeriodChange(period.year, Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <option key={month} value={month}>{month}月</option>)}</select><button type="button" aria-label="下一个月" onClick={() => movePeriod(1)}>›</button><button type="button" className="current-period-button" onClick={returnToCurrentPeriod}>回到当前月</button></div><div className="export-menu">
            <button type="button" className="soft-button" onClick={() => setExportOpen((value) => !value)} aria-haspopup="true" aria-expanded={exportOpen}>导出早报 ▾</button>
            {exportOpen && (
              <div className="export-dropdown" onMouseLeave={() => setExportOpen(false)}>
                <button type="button" onClick={() => { setExportOpen(false); handleExportExcel(); }}>导出 Excel（.xlsx）</button>
                <button type="button" onClick={() => { setExportOpen(false); handleExportPdf(); }}>导出 PDF</button>
              </div>
            )}
          </div></div></div>
      <div className="monthly-board-wrap"><table className="monthly-board">
        <thead><tr><th className="date-col combined-date-col" rowSpan={2}>日期</th>{members.map((person, index) => <th className={index % 2 ? "member-warm" : "member-cool"} colSpan={3} key={person.id}><b>{person.name}</b><small>{totalHours(person.name)}h · {loadFor(person.name)}</small></th>)}</tr><tr>{members.map((person) => <Fragment key={person.id}><th className="duration-col">时段</th><th className="role-col">岗位</th><th className="content-col">工作内容</th></Fragment>)}</tr></thead>
        <tbody>{dates.flatMap((date) => (["上午", "下午"] as const).map((slot, slotIndex) => <tr className={`shooting-period-row shooting-period-${slot === "上午" ? "morning" : "afternoon"}`} key={`${formatDateKey(date)}-${slot}`}>{slotIndex === 0 && <td className="date-col combined-date-col" rowSpan={2}><b>{date.getMonth() + 1}月{date.getDate()}日</b><small>{weekdays[date.getDay()]}</small></td>}{members.map((person) => reportCells(person, date, slot))}</tr>))}</tbody>
        <tfoot><tr><td>周期合计</td>{members.map((person) => <Fragment key={person.id}><td>{totalHours(person.name)}h</td><td>{workDays(person.name)}天</td><td>{loadFor(person.name)}</td></Fragment>)}</tr></tfoot>
      </table></div>
    </section>
  </>;
}

function DashboardView({ projects, personnel, isAdmin, displayName, onEditProject, onOpenProjects }: { projects: Project[]; personnel: Personnel[]; isAdmin: boolean; displayName: string; onEditProject: (index: number) => void; onOpenProjects: (date?: string) => void }) {
  const [opportunityScope, setOpportunityScope] = useState<"month" | "year">("month");
  const [opportunityPeriod, setOpportunityPeriod] = useState(() => { const date = new Date(); const rawMonth = date.getDate() <= 25 ? date.getMonth() + 1 : date.getMonth() + 2; return { year: rawMonth === 13 ? date.getFullYear() + 1 : date.getFullYear(), month: rawMonth === 13 ? 1 : rawMonth }; });
  const [acknowledgedRisks, setAcknowledgedRisks] = useState<string[]>([]);
  useEffect(() => { fetch("/api/risk-acknowledgements").then((response) => response.ok ? response.json() : Promise.reject()).then((data: { acknowledgedKeys: string[] }) => setAcknowledgedRisks(data.acknowledgedKeys)).catch(() => setAcknowledgedRisks([])); }, []);
  const now = new Date();
  const todayKey = formatDateKey(now);
  const todayLabel = `${now.getMonth() + 1}月${now.getDate()}日`;
  const todayProjects = projects.map((project, index) => ({ project, index })).filter(({ project }) => project.date === todayKey);
  const activePersonnel = personnel.filter((person) => person.status === "在职");
  const assignedToday = [...new Set(todayProjects.flatMap(({ project }) => project.crew))];
  const freeToday = activePersonnel.filter((person) => !assignedToday.includes(person.name));
  const completelyUnstaffed = todayProjects.filter(({ project }) => project.crew.length === 0);
  const missingCore = todayProjects.filter(({ project }) => !(project.assignments?.编导?.length) || !(project.assignments?.摄影指导?.length));
  const personProjects = new Map<string, Array<{ project: Project; index: number }>>();
  todayProjects.forEach((item) => item.project.crew.forEach((name) => personProjects.set(name, [...(personProjects.get(name) || []), item])));
  const multipleProjectPeople = [...personProjects.entries()].filter(([, items]) => items.length > 1);
  const samePeriodPeople = multipleProjectPeople.filter(([, items]) => items.some((item, index) => items.some((other, otherIndex) => index !== otherIndex && (item.project.time === "全天" || other.project.time === "全天" || item.project.time === other.project.time))));

  const accountingMonth = now.getDate() <= 25 ? now.getMonth() + 1 : now.getMonth() + 2;
  const accountingYear = accountingMonth === 13 ? now.getFullYear() + 1 : now.getFullYear();
  const normalizedMonth = accountingMonth === 13 ? 1 : accountingMonth;
  const periodStart = new Date(accountingYear, normalizedMonth - 2, 26, 12);
  const periodEnd = new Date(accountingYear, normalizedMonth - 1, 25, 12);
  const inRange = (project: Project, start: Date, end: Date) => { const date = new Date(`${project.date}T12:00:00`); return date >= start && date <= end; };
  const periodProjects = projects.filter((project) => inRange(project, periodStart, periodEnd));
  const datesInPeriod: string[] = [];
  for (let date = new Date(periodStart); date <= periodEnd; date.setDate(date.getDate() + 1)) datesInPeriod.push(formatDateKey(date));
  const workload = activePersonnel.map((person) => {
    const tasks = periodProjects.filter((project) => project.crew.includes(person.name));
    const hours = tasks.reduce((total, project) => total + (project.time === "全天" ? 8 : 4), 0);
    const workDates = new Set(tasks.map((project) => project.date));
    const longest = datesInPeriod.reduce((result, date) => { const current = workDates.has(date) ? result.current + 1 : 0; return { current, max: Math.max(result.max, current) }; }, { current: 0, max: 0 }).max;
    const state = hours >= 120 || longest >= 6 ? "高负荷" : hours >= 80 || longest >= 4 ? "需关注" : "正常";
    return { name: person.name, hours, days: workDates.size, longest, projects: tasks.length, state };
  }).sort((a, b) => b.hours - a.hours || b.longest - a.longest);
  const workloadAlerts = workload.filter((item) => item.state !== "正常");

  const opportunityRoles = [
    { key: "wedding-director", short: "婚编", label: "婚礼编导", source: "编导", matches: ["婚礼当天", "婚礼拍摄"] },
    { key: "wedding-main", short: "婚主", label: "婚礼主机", source: "摄影指导", matches: ["婚礼当天", "婚礼拍摄"] },
    { key: "wedding-second", short: "婚副", label: "婚礼副机", source: "副机", matches: ["婚礼当天", "婚礼拍摄"] },
    { key: "wedding-roaming", short: "婚游", label: "婚礼游机", source: "游机", matches: ["婚礼当天", "婚礼拍摄"] },
    { key: "business-director", short: "商编", label: "商业编导", source: "编导", matches: ["商业", "短视频", "运营部"] },
    { key: "business-main", short: "商主", label: "商业主机", source: "摄影指导", matches: ["商业", "短视频", "运营部"] },
    { key: "business-assistant", short: "商助", label: "商业助理", source: "游机", matches: ["商业", "短视频", "运营部"] },
  ];
  const opportunityRange = (year: number, month: number) => ({ start: new Date(year, month - 2, 26, 12), end: new Date(year, month - 1, 25, 12) });
  const selectedOpportunityRange = opportunityRange(opportunityPeriod.year, opportunityPeriod.month);
  const projectsForOpportunityMonth = (year: number, month: number) => { const range = opportunityRange(year, month); return projects.filter((project) => inRange(project, range.start, range.end)); };
  const countRole = (name: string, role: typeof opportunityRoles[number], sourceProjects: Project[]) => sourceProjects.filter((project) => role.matches.includes(project.type) && (project.assignments?.[role.source] || []).includes(name)).length;
  const opportunityMonthProjects = projectsForOpportunityMonth(opportunityPeriod.year, opportunityPeriod.month);
  const monthlyOpportunityRows = activePersonnel.map((person) => { const counts = opportunityRoles.map((role) => countRole(person.name, role, opportunityMonthProjects)); return { person, counts, total: counts.reduce((sum, count) => sum + count, 0) }; });
  const annualOpportunityRows = activePersonnel.map((person) => ({ person, months: Array.from({ length: 12 }, (_, index) => { const month = index + 1; const monthProjects = projectsForOpportunityMonth(opportunityPeriod.year, month); const counts = opportunityRoles.map((role) => countRole(person.name, role, monthProjects)); return { month, counts, total: counts.reduce((sum, count) => sum + count, 0) }; }) }));
  const moveOpportunityMonth = (offset: number) => { const next = new Date(opportunityPeriod.year, opportunityPeriod.month - 1 + offset, 1, 12); setOpportunityPeriod({ year: next.getFullYear(), month: next.getMonth() + 1 }); };

  const allRiskItems = [
    ...samePeriodPeople.map(([name, items]) => ({ key: `conflict:${todayKey}:${name}:${items.map((item) => item.project.id || item.project.title).join(",")}`, level: "critical", title: `${name}存在同时段冲突`, detail: items.map((item) => item.project.title).join("；"), projectDate: items[0]?.project.date })),
    ...completelyUnstaffed.map(({ project }) => ({ key: `unstaffed:${project.date}:${project.id || project.title}`, level: "critical", title: "项目尚未安排人员", detail: project.title, projectDate: project.date })),
    ...todayProjects.filter(({ project }) => project.status !== "已确定").map(({ project }) => ({ key: `pending:${project.date}:${project.id || project.title}`, level: "warning", title: "待定项目需要确认", detail: project.title, projectDate: project.date })),
    ...multipleProjectPeople.filter(([name]) => !samePeriodPeople.some(([conflictName]) => conflictName === name)).map(([name, items]) => ({ key: `multiple:${todayKey}:${name}:${items.map((item) => item.project.id || item.project.title).join(",")}`, level: "warning", title: `${name}当天参与${items.length}个项目`, detail: items.map((item) => item.project.title).join("；"), projectDate: items[0]?.project.date })),
    ...missingCore.map(({ project }) => { const missing = [!project.assignments?.编导?.length ? "编导" : "", !project.assignments?.摄影指导?.length ? "摄影指导" : ""].filter(Boolean); return { key: `core:${project.date}:${project.id || project.title}:${missing.join(",")}`, level: "warning", title: `核心岗位未安排：${missing.join("、")}`, detail: project.title, projectDate: project.date }; }),
    ...workloadAlerts.slice(0, 6).map((item) => ({ key: `workload:${accountingYear}-${normalizedMonth}:${item.name}:${item.state}`, level: item.state === "高负荷" ? "critical" : "attention", title: `${item.name} · ${item.state}`, detail: `${item.hours}h · ${item.days}个工作日 · 最长连拍${item.longest}天`, projectDate: undefined })),
  ];
  const riskItems = allRiskItems.map((item) => ({ ...item, acknowledgementKey: `${todayKey}:${item.key}` })).filter((item) => !acknowledgedRisks.includes(item.acknowledgementKey));
  const acknowledgeRisk = async (riskKey: string) => {
    setAcknowledgedRisks((items) => [...items, riskKey]);
    try { const response = await fetch("/api/risk-acknowledgements", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ riskKey, acknowledgedBy: displayName }) }); if (!response.ok) throw new Error(); }
    catch { setAcknowledgedRisks((items) => items.filter((key) => key !== riskKey)); }
  };

  const dashExportTitle = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 档期看板`;
  const dashExportSubtitle = `工作量核算周期：${periodStart.getFullYear()}年${periodStart.getMonth() + 1}月26日—${periodEnd.getFullYear()}年${periodEnd.getMonth() + 1}月25日`;
  const opportunityHeader = opportunityScope === "month"
    ? ["同事", "合计", ...opportunityRoles.map((role) => role.label)]
    : ["同事", ...Array.from({ length: 12 }, (_, index) => `${index + 1}月`), "全年合计"];
  const [dashExportOpen, setDashExportOpen] = useState(false);
  const dashExportSheets = (): SheetSpec[] => {
    const todayRows: Cell[][] = todayProjects.map(({ project }) => [project.time, project.status, project.title, project.type, project.crew.join("、")]);
    const riskRows: Cell[][] = riskItems.map((item) => [item.level, item.title, item.detail]);
    const opportunityRows: Cell[][] = (opportunityScope === "month" ? monthlyOpportunityRows : annualOpportunityRows).map((row) => {
      if (opportunityScope === "month") {
        const monthly = row as { person: Personnel; counts: number[]; total: number };
        return [monthly.person.name, monthly.total, ...monthly.counts] as Cell[];
      }
      const annual = row as { person: Personnel; months: Array<{ month: number; counts: number[]; total: number }> };
      return [annual.person.name, ...annual.months.map((month) => month.total), annual.months.reduce((sum, month) => sum + month.total, 0)] as Cell[];
    });
    return [
      { name: "今日项目全景", header: ["时间", "状态", "项目名称", "类型", "拍摄人员"], rows: todayRows },
      { name: "风险与管理提醒", header: ["级别", "标题", "详情"], rows: riskRows },
      { name: "拍摄机会汇总", header: opportunityHeader, rows: opportunityRows },
    ];
  };
  const handleDashExportXlsx = () => exportWorkbook(`档期看板_${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}.xlsx`, dashExportSheets());
  const handleDashExportPdf = () => exportPrintPdfMulti(dashExportTitle, dashExportSubtitle, [
    { heading: "今日项目全景", header: ["时间", "状态", "项目名称", "类型", "拍摄人员"], rows: todayProjects.map(({ project }) => [project.time, project.status, project.title, project.type, project.crew.join("、")]) },
    { heading: "风险与管理提醒", header: ["级别", "标题", "详情"], rows: riskItems.map((item) => [item.level, item.title, item.detail]) },
    { heading: `拍摄机会汇总（${opportunityScope === "month" ? `${opportunityPeriod.year}年${opportunityPeriod.month}月` : `${opportunityPeriod.year}全年`}）`, header: opportunityHeader, rows: dashExportSheets()[2].rows },
  ]);

  return <div className="dashboard-view">
    <section className="dashboard-hero"><div><p className="eyebrow">{todayLabel} · 团队实时状态</p><h2>今天的项目、人员与风险一屏掌握</h2><p>工作量核算周期：{periodStart.getMonth() + 1}月26日—{periodEnd.getMonth() + 1}月25日</p></div><div className="hero-actions"><div className="export-menu"><button type="button" className="soft-button" onClick={() => setDashExportOpen((value) => !value)} aria-haspopup="true" aria-expanded={dashExportOpen}>导出看板 ▾</button>{dashExportOpen && (<div className="export-dropdown" onMouseLeave={() => setDashExportOpen(false)}><button type="button" onClick={() => { setDashExportOpen(false); handleDashExportXlsx(); }}>导出 Excel（.xlsx）</button><button type="button" onClick={() => { setDashExportOpen(false); handleDashExportPdf(); }}>导出 PDF</button></div>)}</div><button className="soft-button" onClick={onOpenProjects}>查看项目总表</button></div></section>
    <section className="dashboard-metrics">
      <article><small>今日出勤</small><strong>{assignedToday.length}</strong><span>人参与拍摄</span></article>
      <article className="metric-free"><small>今日空闲</small><strong>{freeToday.length}</strong><span title={freeToday.map((person) => person.name).join("、")}>{freeToday.map((person) => person.name).join("、") || "暂无空闲人员"}</span></article>
      <article className={riskItems.length ? "metric-risk" : ""}><small>风险提醒</small><strong>{riskItems.length}</strong><span>含冲突、待定、缺岗与负荷提醒</span></article>
    </section>
    <section className="dashboard-main-grid">
      <article className="dashboard-card today-project-card"><div className="dashboard-card-head"><div><h3>今日项目全景</h3><p>{todayLabel}的全部项目与人员情况</p></div><span>{todayProjects.length} 个</span></div><div className="dashboard-project-list">{todayProjects.length ? todayProjects.map(({ project, index }) => <button key={`${project.title}-${index}`} onClick={() => isAdmin ? onEditProject(index) : undefined}><span className="dashboard-project-time">{project.time}<i className={project.status === "已确定" ? "confirmed" : "pending"}>{project.status}</i></span><span className="dashboard-project-main"><b>{project.title}</b><span className={`project-type-badge ${projectTypeClass(project.type)}`}>{project.type}</span></span><span className="dashboard-project-crew"><b>{project.crew.length}</b>人<small>{project.crew.slice(0, 4).join("、") || "尚未安排"}</small></span></button>) : <div className="dashboard-empty">今天暂无拍摄项目</div>}</div></article>
      <article className="dashboard-card risk-card"><div className="dashboard-card-head"><div><h3>风险与管理提醒</h3><p>每日重新提醒；当天处理后点击“已确认”即可隐藏</p></div><span className={riskItems.length ? "risk-count" : ""}>{riskItems.length} 条</span></div><div className="risk-list">{riskItems.length ? riskItems.slice(0, 10).map((item) => <div className={`risk-item ${item.level}`} key={item.key}><i>!</i><button type="button" className="risk-link" disabled={!item.projectDate} onClick={() => item.projectDate && onOpenProjects(item.projectDate)}><b>{item.title}</b><p>{item.detail}</p>{item.projectDate && <small>查看相关项目 ›</small>}</button><button type="button" className="risk-confirm" onClick={() => void acknowledgeRisk(item.acknowledgementKey)}>已确认</button></div>) : <div className="dashboard-empty">当前没有需要处理的风险</div>}</div></article>
    </section>
    <section className="dashboard-card opportunity-card"><div className="dashboard-card-head opportunity-matrix-head"><div><h3>拍摄机会汇总</h3><p>{opportunityScope === "month" ? `${selectedOpportunityRange.start.getFullYear()}年${selectedOpportunityRange.start.getMonth() + 1}月26日—${selectedOpportunityRange.end.getFullYear()}年${selectedOpportunityRange.end.getMonth() + 1}月25日` : `${opportunityPeriod.year}核算年度`} · 每位同事一行</p></div><div className="opportunity-head-actions">{opportunityScope === "month" && <div className="opportunity-month-nav"><button type="button" aria-label="上一个月" onClick={() => moveOpportunityMonth(-1)}>‹</button><b>{opportunityPeriod.year}年{opportunityPeriod.month}月</b><button type="button" aria-label="下一个月" onClick={() => moveOpportunityMonth(1)}>›</button></div>}<div className="opportunity-scope-switch" role="group" aria-label="拍摄机会统计范围"><button type="button" className={opportunityScope === "month" ? "active" : ""} aria-pressed={opportunityScope === "month"} onClick={() => setOpportunityScope("month")}>当月</button><button type="button" className={opportunityScope === "year" ? "active" : ""} aria-pressed={opportunityScope === "year"} onClick={() => setOpportunityScope("year")}>全年</button></div></div></div><div className="opportunity-matrix-wrap">{opportunityScope === "month" ? <table className="opportunity-person-matrix monthly"><thead><tr><th rowSpan={2}>同事</th><th rowSpan={2}>合计</th><th colSpan={4}>婚礼当天</th><th colSpan={3}>商短运</th></tr><tr>{opportunityRoles.map((role) => <th key={role.key}>{role.label}</th>)}</tr></thead><tbody>{monthlyOpportunityRows.map((row) => <tr key={row.person.id}><th><b>{row.person.name}</b><small>{row.person.group}</small></th><td className="opportunity-total">{row.total}</td>{row.counts.map((count, index) => <td className={index < 4 ? "wedding-cell" : "business-cell"} key={opportunityRoles[index].key}>{count || "—"}</td>)}</tr>)}</tbody></table> : <table className="opportunity-person-matrix annual"><thead><tr><th>同事</th><th>全年合计</th>{Array.from({ length: 12 }, (_, index) => <th key={index}>{index + 1}月</th>)}</tr></thead><tbody>{annualOpportunityRows.map((row) => <tr key={row.person.id}><th><b>{row.person.name}</b><small>{row.person.group}</small></th><td className="opportunity-total">{row.months.reduce((sum, month) => sum + month.total, 0)}</td>{row.months.map((month) => <td key={month.month}>{month.total ? <div className="annual-opportunity-cell"><strong>{month.total}</strong><span>{month.counts.map((count, index) => count ? `${opportunityRoles[index].short}${count}` : "").filter(Boolean).join(" · ")}</span></div> : <span className="no-opportunity">—</span>}</td>)}</tr>)}</tbody></table>}</div><div className="opportunity-matrix-legend"><span><i className="wedding-dot" />婚礼：婚编、婚主、婚副、婚游</span><span><i className="business-dot" />商短运：商编、商主、商助</span></div></section>
  </div>;
}

function ProjectsView({ projects, isAdmin, period, onPeriodChange, onAdd, onEdit, onQuickUpdate, onAssign, onDelete }: { projects: Project[]; isAdmin: boolean; period: { year: number; month: number }; onPeriodChange: (year: number, month: number) => void; onAdd: (date?: string) => void; onEdit: (index: number) => void; onQuickUpdate: (index: number, changes: Partial<Pick<Project, "time" | "status">>) => void; onAssign: (index: number, role?: string) => void; onDelete: (index: number) => void }) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const grouped = projects.reduce<Map<string, { project: Project; index: number }[]>>((map, project, index) => {
    const items = map.get(project.date) || [];
    items.push({ project, index });
    map.set(project.date, items);
    return map;
  }, new Map());
  const periodStart = new Date(period.year, period.month - 2, 26, 12);
  const periodEnd = new Date(period.year, period.month - 1, 25, 12);
  const days: Array<readonly [string, { project: Project; index: number }[]]> = [];
  for (let date = new Date(periodStart); date <= periodEnd; date.setDate(date.getDate() + 1)) {
    const key = formatDateKey(date);
    days.push([key, grouped.get(key) || []] as const);
  }
  const periodProjectCount = days.reduce((total, [, items]) => total + items.length, 0);
  const movePeriod = (offset: number) => { const next = new Date(period.year, period.month - 1 + offset, 1, 12); onPeriodChange(next.getFullYear(), next.getMonth() + 1); };
  const returnToCurrentPeriod = () => { const today = new Date(); onPeriodChange(today.getFullYear(), today.getMonth() + 1); };
  const namesFor = (project: Project, role: string) => project.assignments?.[role]?.join("、") || "—";
  const conflictMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const project of projects) {
      for (const name of project.crew) {
        const overlapping = projects.filter((other) => other !== project && other.date === project.date && other.crew.includes(name) && (other.time === "全天" || project.time === "全天" || other.time === project.time));
        if (overlapping.length) {
          const key = `${project.date}|${name}`;
          map.set(key, [...new Set([...(map.get(key) || []), ...overlapping.map((other) => other.title)])]);
        }
      }
    }
    return map;
  }, [projects]);
  const assignmentCell = (project: Project, index: number, role: string) => {
    const names = project.assignments?.[role] || [];
    const stateClass = names.length ? "filled-assignment" : "empty-assignment";
    const content = names.length ? (
      <span className="role-names">
        {names.map((name, nameIndex) => {
          const conflicts = conflictMap.get(`${project.date}|${name}`);
          return <Fragment key={name}>{nameIndex > 0 && <span className="name-sep">、</span>}<span className={`role-name${conflicts ? " conflict-name" : ""}`} title={conflicts ? `与同日其他拍摄冲突：${conflicts.join("、")}` : undefined}>{name}</span></Fragment>;
        })}
      </span>
    ) : "—";
    return <td className={`${isAdmin ? "assignable-role-cell " : ""}${stateClass}`}>{isAdmin ? <button aria-label={`为${project.title}安排${role}`} onClick={() => onAssign(index, role)}>{content}</button> : content}</td>;
  };
  const [projectExportOpen, setProjectExportOpen] = useState(false);
  const projectExportHeader = ["日期", "星期", "时间", "项目名称", "状态", "类型", "编导", "摄影指导", "副机", "游机", "剪辑师", "随岗"];
  const projectExportRows = (): Cell[][] => {
    const rows: Cell[][] = [];
    for (const [date, items] of days) {
      const parsed = new Date(`${date}T12:00:00`);
      const weekday = weekdays[parsed.getDay()];
      for (const { project } of items) {
        rows.push([
          `${parsed.getMonth() + 1}月${parsed.getDate()}日`,
          weekday,
          project.time,
          project.title,
          project.status,
          project.type,
          namesFor(project, "编导"),
          namesFor(project, "摄影指导"),
          namesFor(project, "副机"),
          namesFor(project, "游机"),
          namesFor(project, "剪辑师"),
          namesFor(project, "随岗"),
        ]);
      }
    }
    return rows;
  };
  const handleExportProjectsExcel = () => exportXlsx(`拍摄项目总表_${period.year}${String(period.month).padStart(2, "0")}.xlsx`, [`${period.year}年${period.month}月拍摄项目总表`, `核算周期：${periodStart.getFullYear()}年${periodStart.getMonth() + 1}月26日—${periodEnd.getFullYear()}年${periodEnd.getMonth() + 1}月25日 · 共 ${periodProjectCount} 条`], projectExportHeader, projectExportRows(), "拍摄项目总表");
  const handleExportProjectsPdf = () => exportPrintPdf(`${period.year}年${period.month}月拍摄项目总表`, `核算周期：${periodStart.getFullYear()}年${periodStart.getMonth() + 1}月26日—${periodEnd.getFullYear()}年${periodEnd.getMonth() + 1}月25日 · 共 ${periodProjectCount} 条`, projectExportHeader, projectExportRows());

  return <section className="panel simple-panel projects-panel">
    <div className="panel-head period-panel-head"><div><h2>{period.year}年{period.month}月拍摄项目总表</h2><p>核算周期：{periodStart.getFullYear()}年{periodStart.getMonth() + 1}月26日—{periodEnd.getFullYear()}年{periodEnd.getMonth() + 1}月25日，共 {periodProjectCount} 条拍摄安排</p></div><div className="period-controls"><button type="button" aria-label="上一个月" onClick={() => movePeriod(-1)}>‹</button><select aria-label="选择年份" value={period.year} onChange={(event) => onPeriodChange(Number(event.target.value), period.month)}>{Array.from({ length: 12 }, (_, index) => 2024 + index).map((year) => <option key={year} value={year}>{year}年</option>)}</select><select aria-label="选择月份" value={period.month} onChange={(event) => onPeriodChange(period.year, Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <option key={month} value={month}>{month}月</option>)}</select><button type="button" aria-label="下一个月" onClick={() => movePeriod(1)}>›</button><button type="button" className="current-period-button" onClick={returnToCurrentPeriod}>回到当前月</button></div><div className="export-menu"><button type="button" className="soft-button" onClick={() => setProjectExportOpen((value) => !value)} aria-haspopup="true" aria-expanded={projectExportOpen}>导出总表 ▾</button>{projectExportOpen && (<div className="export-dropdown" onMouseLeave={() => setProjectExportOpen(false)}><button type="button" onClick={() => { setProjectExportOpen(false); handleExportProjectsExcel(); }}>导出 Excel（.xlsx）</button><button type="button" onClick={() => { setProjectExportOpen(false); handleExportProjectsPdf(); }}>导出 PDF</button></div>)}</div></div>
    <div className="project-master-table-wrap"><table className="daily-table project-master-table">
      <thead><tr><th>日期</th><th>时间</th><th>项目信息</th><th>项目状态</th><th>项目类型</th><th>编导</th><th>摄影指导</th><th>副机</th><th>游机</th><th>剪辑师</th><th>随岗</th>{isAdmin && <th>操作</th>}</tr></thead>
      {days.map(([date, items]) => {
        const parsed = new Date(`${date}T12:00:00`);
        return <tbody className={items.length ? "project-day-body" : "project-day-body empty-day-body"} id={`day-${date}`} key={date}>{items.length ? items.map(({ project, index }, itemIndex) => <tr key={`${project.title}-${index}`}>
          {itemIndex === 0 && <th className="daily-date-cell" rowSpan={items.length}><strong>{parsed.getMonth() + 1}月{parsed.getDate()}日</strong><small>{weekdays[parsed.getDay()]}</small></th>}
          <td className={isAdmin ? "inline-edit-cell" : ""}>{isAdmin ? <span className="inline-select-shell time-shell"><span className="inline-select-label">{project.time}</span><select className="inline-project-select" aria-label={`修改${project.title}的时间`} value={project.time} onChange={(event) => onQuickUpdate(index, { time: event.target.value })}><option>上午</option><option>下午</option><option>全天</option></select></span> : <b className="time-chip">{project.time}</b>}</td>
          <td className={isAdmin ? "editable-project-cell" : ""}>{isAdmin ? <button type="button" aria-label={`编辑项目：${project.title}`} onClick={() => onEdit(index)}><strong>{project.title}</strong><small>点击编辑</small></button> : <strong>{project.title}</strong>}</td><td className={`project-status-cell${isAdmin ? " inline-edit-cell" : ""}`}>{isAdmin ? <span className={`inline-select-shell status-shell ${project.status === "已确定" ? "confirmed" : "pending"}`}><span className="inline-select-label">{project.status}</span><select className="inline-project-select" aria-label={`修改${project.title}的项目状态`} value={project.status} onChange={(event) => onQuickUpdate(index, { status: event.target.value })}><option>待定</option><option>已确定</option></select></span> : <span className={`status-dot ${project.status === "已确定" ? "confirmed" : "pending"}`}>{project.status}</span>}</td><td className={`project-type-cell${isAdmin ? " editable-type-cell" : ""}`}>{isAdmin ? <button type="button" aria-label={`修改${project.title}的项目类型`} onClick={() => onEdit(index)}><span className={`project-type-badge ${projectTypeClass(project.type)}`}>{project.type}</span><small>点击修改</small></button> : <span className={`project-type-badge ${projectTypeClass(project.type)}`}>{project.type}</span>}</td>
          {assignmentCell(project, index, "编导")}{assignmentCell(project, index, "摄影指导")}{assignmentCell(project, index, "副机")}{assignmentCell(project, index, "游机")}{assignmentCell(project, index, "剪辑师")}{assignmentCell(project, index, "随岗")}
          {isAdmin && <td><div className="table-actions"><button className="table-action delete-action" onClick={() => onDelete(index)}>删除</button></div></td>}
        </tr>) : <tr><th className="daily-date-cell"><strong>{parsed.getMonth() + 1}月{parsed.getDate()}日</strong><small>{weekdays[parsed.getDay()]}</small></th><td colSpan={isAdmin ? 11 : 10}>{isAdmin ? <button type="button" className="empty-day-note empty-day-add" aria-label={`在${parsed.getMonth() + 1}月${parsed.getDate()}日新增拍摄项目`} onClick={() => onAdd(date)}><span>＋</span><b>当日暂无拍摄安排，点击新增项目</b></button> : <div className="empty-day-note">当日暂无拍摄安排</div>}</td></tr>}</tbody>;
      })}
    </table></div>
  </section>;
}

function MineView({ name, projects, reports, period, onPeriodChange, onSave }: { name: string; projects: Project[]; reports: PersonalReport[]; period: { year: number; month: number }; onPeriodChange: (year: number, month: number) => void; onSave: (report: PersonalReport) => Promise<boolean> }) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const periodStart = new Date(period.year, period.month - 2, 26, 12);
  const periodEnd = new Date(period.year, period.month - 1, 25, 12);
  const days: Date[] = [];
  for (let date = new Date(periodStart); date <= periodEnd; date.setDate(date.getDate() + 1)) days.push(new Date(date));
  const [editing, setEditing] = useState<{ date: string; period: "上午" | "下午"; content: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const movePeriod = (offset: number) => { const next = new Date(period.year, period.month - 1 + offset, 1, 12); onPeriodChange(next.getFullYear(), next.getMonth() + 1); };
  const returnToCurrentPeriod = () => { const today = new Date(); onPeriodChange(today.getFullYear(), today.getMonth() + 1); };
  const projectTasks = (date: string, slotPeriod: "上午" | "下午") => projects.filter((project) => project.date === date && (project.time === slotPeriod || project.time === "全天") && assignmentsFor(project, name).length).map((project) => ({ title: project.title, roles: assignmentsFor(project, name).join("/") }));
  const personalTask = (date: string, slotPeriod: "上午" | "下午") => reports.find((report) => report.userId === name && report.date === date && report.period === slotPeriod);
  const startEditing = (date: string, slotPeriod: "上午" | "下午") => setEditing({ date, period: slotPeriod, content: personalTask(date, slotPeriod)?.content || "" });
  const submitPersonal = async () => { if (!editing) return; setSaving(true); const saved = await onSave({ userId: name, ...editing }); setSaving(false); if (saved) setEditing(null); };
  const renderSlot = (date: string, slotPeriod: "上午" | "下午") => {
    const tasks = projectTasks(date, slotPeriod);
    const personal = personalTask(date, slotPeriod);
    return <div className="mine-slot-content">{tasks.length > 0 && <div className="locked">{tasks.map((task) => <span className="mine-task" key={`${task.title}-${task.roles}`}>{task.title}<small>{task.roles} · 来自项目总表 · 不可修改</small></span>)}</div>}{personal ? <button type="button" className="personal" onClick={() => startEditing(date, slotPeriod)}>{personal.content}<small>个人填写 · 已同步到组别早报 · 点击修改</small></button> : <button type="button" className="empty" onClick={() => startEditing(date, slotPeriod)}>＋ 填写其他工作</button>}</div>;
  };
  return <section className="mine-layout"><div className="panel simple-panel"><div className="panel-head mine-period-head"><div><h2>{name}的{period.month}月早报</h2><p>核算周期：{periodStart.getFullYear()}年{periodStart.getMonth() + 1}月26日—{periodEnd.getFullYear()}年{periodEnd.getMonth() + 1}月25日</p></div><div className="period-controls"><button type="button" aria-label="上一个月" onClick={() => movePeriod(-1)}>‹</button><select aria-label="选择年份" value={period.year} onChange={(event) => onPeriodChange(Number(event.target.value), period.month)}>{Array.from({ length: 12 }, (_, index) => 2024 + index).map((year) => <option key={year} value={year}>{year}年</option>)}</select><select aria-label="选择月份" value={period.month} onChange={(event) => onPeriodChange(period.year, Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <option key={month} value={month}>{month}月</option>)}</select><button type="button" aria-label="下一个月" onClick={() => movePeriod(1)}>›</button><button type="button" className="current-period-button" onClick={returnToCurrentPeriod}>回到当前月</button></div></div><div className="my-report-table-wrap"><table className="my-report-table"><thead><tr><th>日期</th><th>时段</th><th>具体工作内容</th></tr></thead><tbody>{days.flatMap((date) => (["上午", "下午"] as const).map((slotPeriod, slotIndex) => { const dateKey = formatDateKey(date); return <tr key={`${dateKey}-${slotPeriod}`}>{slotIndex === 0 && <th rowSpan={2}><b>{date.getMonth() + 1}月{date.getDate()}日</b><small className={`weekday-${date.getDay()}`}>{weekdays[date.getDay()]}</small></th>}<td className="mine-period-cell">{slotPeriod}</td><td className="mine-content-cell">{renderSlot(dateKey, slotPeriod)}</td></tr>; }))}</tbody></table></div></div><aside className="rule-card"><span>ℹ</span><h3>填写与同步规则</h3><p>管理员安排的拍摄项目会自动显示且不可修改。你填写的其他工作会同步到所属组别早报，但不会进入项目总表。</p></aside>{editing && <div className="modal-backdrop" onMouseDown={() => !saving && setEditing(null)}><section className="modal personal-report-modal" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={() => setEditing(null)}>×</button><p className="eyebrow">填写其他工作</p><h2>{editing.date} · {editing.period}</h2><p className="modal-copy">填写后会立即同步到你的早报和所属组别早报。</p><textarea autoFocus value={editing.content} onChange={(event) => setEditing({ ...editing, content: event.target.value })} placeholder="例如：客户沟通、设备整理、方案准备、培训学习……" /><div className="modal-actions"><button type="button" onClick={() => setEditing(null)}>取消</button>{personalTask(editing.date, editing.period) && <button type="button" className="delete-report-button" disabled={saving} onClick={() => setEditing({ ...editing, content: "" })}>清空内容</button>}<button type="button" className="primary" disabled={saving || !editing.content.trim() && !personalTask(editing.date, editing.period)} onClick={submitPersonal}>{saving ? "保存中…" : editing.content.trim() ? "保存" : "确认删除"}</button></div></section></div>}</section>;
}

function WeekReportView({ projects, personalReports, personnel, personnelOrder }: { projects: Project[]; personalReports: PersonalReport[]; personnel: Personnel[]; personnelOrder: Record<string, string[]> }) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const [group, setGroup] = useState<"拍摄组" | "剪辑组">("拍摄组");
  const [weekOffset, setWeekOffset] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);

  const today = new Date();
  const mondayOffset = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset + weekOffset * 7, 12, 0, 0, 0);
  const days: Date[] = [];
  for (let index = 0; index < 7; index++) { const day = new Date(monday); day.setDate(monday.getDate() + index); days.push(day); }

  const availableMembers = personnel.filter((person) => person.group === group && person.status === "在职");
  const order = personnelOrder[group] || [];
  const members = [...availableMembers].sort((a, b) => {
    const ai = order.indexOf(a.name); const bi = order.indexOf(b.name);
    return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
  });

  const tasksFor = (name: string, date: Date) => projects.filter((project) => project.date === formatDateKey(date) && project.crew.includes(name));
  const personalFor = (name: string, date: Date) => personalReports.filter((report) => report.userId === name && report.date === formatDateKey(date));
  const slotTasks = (name: string, date: Date, slot: "上午" | "下午") => {
    const all = tasksFor(name, date);
    return slot === "上午" ? all.filter((project) => project.time === "上午" || project.time === "全天") : all.filter((project) => project.time === "下午");
  };
  const hoursFor = (tasks: Project[], reports: PersonalReport[] = []) => Math.min(8, tasks.reduce((total, project) => total + (project.time === "全天" ? 8 : 4), 0) + reports.length * 4);
  const totalHours = (name: string) => days.reduce((total, date) => total + hoursFor(slotTasks(name, date, "上午").concat(slotTasks(name, date, "下午")), personalFor(name, date)), 0);
  const workDays = (name: string) => days.filter((date) => tasksFor(name, date).length > 0 || personalFor(name, date).length > 0).length;
  const longestStreak = (name: string) => days.reduce((result, date) => { const next = tasksFor(name, date).length || personalFor(name, date).length ? result.current + 1 : 0; return { current: next, max: Math.max(result.max, next) }; }, { current: 0, max: 0 }).max;
  const loadFor = (name: string) => { const hours = totalHours(name); const streak = longestStreak(name); return hours >= 120 || streak >= 6 ? "高负荷" : hours >= 80 || streak >= 4 ? "需关注" : "正常"; };

  const cellContent = (person: Personnel, date: Date, slot: "上午" | "下午") => {
    const tasks = slotTasks(person.name, date, slot);
    const personal = personalFor(person.name, date).filter((report) => report.period === slot);
    if (!tasks.length && !personal.length) return null;
    const roles = [...new Set([...tasks.flatMap((project) => assignmentsFor(project, person.name)), ...(personal.length ? ["其他"] : [])])];
    const contents = [...tasks.map((project) => project.title), ...personal.map((report) => `${report.period}：${report.content}`)];
    return <div className="week-slot"><span className="week-slot-period">{slot}</span><div className="week-slot-body"><div className="role-tags">{roles.map((role) => <span className={`role-tag ${roleTone(role)}`} key={role}>{role}</span>)}</div><div className="week-slot-content">{contents.join("；")}</div></div></div>;
  };

  const weekLabel = `${days[0].getMonth() + 1}月${days[0].getDate()}日 — ${days[6].getMonth() + 1}月${days[6].getDate()}日`;
  const exportHeader = ["日期", "星期", "姓名", "岗位", "工作内容"];
  const exportRows = (): Cell[][] => {
    const rows: Cell[][] = [];
    for (const date of days) {
      const weekday = weekdays[date.getDay()];
      const dateLabel = `${date.getMonth() + 1}月${date.getDate()}日`;
      for (const slot of ["上午", "下午"] as const) {
        for (const person of members) {
          const tasks = slotTasks(person.name, date, slot);
          const personal = personalFor(person.name, date).filter((report) => report.period === slot);
          if (!tasks.length && !personal.length) continue;
          const roles = [...new Set([...tasks.flatMap((project) => assignmentsFor(project, person.name)), ...(personal.length ? ["其他"] : [])])];
          const contents = [...tasks.map((project) => project.title), ...personal.map((report) => `${report.period}：${report.content}`)];
          rows.push([dateLabel, weekday, person.name, roles.join("/"), contents.join("；")]);
        }
      }
    }
    return rows;
  };
  const handleExportXlsx = () => exportXlsx(`周报_${group}_${formatDateKey(days[0])}_${formatDateKey(days[6])}.xlsx`, [`${weekLabel} · ${group}周报（按周工时）`], exportHeader, exportRows(), `${group}周报`);
  const handleExportPdf = () => exportPrintPdf(`${weekLabel} · ${group}周报`, "按周工时与排期汇总", exportHeader, exportRows());

  return <section className="panel simple-panel weekly-panel">
    <div className="panel-head report-period-head"><div><h2>{weekLabel} · {group}周报</h2><p>按周工时与排期汇总 · 人员顺序与人员池同步</p></div><div className="report-head-actions"><div className="segmented" role="group" aria-label="选择组别"><button className={group === "拍摄组" ? "active" : ""} onClick={() => setGroup("拍摄组")}>拍摄组</button><button className={group === "剪辑组" ? "active" : ""} onClick={() => setGroup("剪辑组")}>剪辑组</button></div><div className="period-controls"><button type="button" aria-label="上一周" onClick={() => setWeekOffset((value) => value - 1)}>‹</button><button type="button" className="current-period-button" onClick={() => setWeekOffset(0)}>本周</button><button type="button" aria-label="下一周" onClick={() => setWeekOffset((value) => value + 1)}>›</button></div><div className="export-menu"><button type="button" className="soft-button" onClick={() => setExportOpen((value) => !value)} aria-haspopup="true" aria-expanded={exportOpen}>导出周报 ▾</button>{exportOpen && (<div className="export-dropdown" onMouseLeave={() => setExportOpen(false)}><button type="button" onClick={() => { setExportOpen(false); handleExportXlsx(); }}>导出 Excel（.xlsx）</button><button type="button" onClick={() => { setExportOpen(false); handleExportPdf(); }}>导出 PDF</button></div>)}</div></div></div>
    <div className="weekly-board-wrap"><table className="weekly-board">
      <thead><tr><th className="member-column">成员</th>{days.map((date, index) => <th key={index} className={index === 0 ? "weekday-col" : ""}><b>{date.getMonth() + 1}月{date.getDate()}日</b><small>{weekdays[date.getDay()]}</small></th>)}<th className="summary-column">总工时</th><th className="summary-column">工作天</th><th className="summary-column">负荷</th></tr></thead>
      <tbody>{members.map((person) => <tr key={person.id}><td className="member-column"><b>{person.name}</b><small>{loadFor(person.name)}</small></td>{days.map((date, index) => <td key={index} className={index === 0 ? "weekday-col" : ""}>{cellContent(person, date, "上午")}{cellContent(person, date, "下午")}</td>)}<td className="summary-column"><b>{totalHours(person.name)}h</b></td><td className="summary-column">{workDays(person.name)}天</td><td className="summary-column"><span className={`load-badge ${loadFor(person.name)}`}>{loadFor(person.name)}</span></td></tr>)}</tbody>
    </table></div>
  </section>;
}

function PersonnelView({ personnel, isAdmin, personnelOrder, onOrderChange }: { personnel: Personnel[]; isAdmin: boolean; personnelOrder: Record<string, string[]>; onOrderChange: (group: string, names: string[]) => void }) {
  const groups = ["拍摄组", "剪辑组", "轮岗"];
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [draggingMember, setDraggingMember] = useState<{ group: string; name: string } | null>(null);
  const orderedMembers = (group: string) => {
    const order = personnelOrder[group] || [];
    return personnel.filter((person) => person.group === group).sort((a, b) => {
      const aIndex = order.indexOf(a.name);
      const bIndex = order.indexOf(b.name);
      return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
    });
  };
  const moveMember = (group: string, name: string, targetName: string) => {
    if (name === targetName) return;
    const members = orderedMembers(group);
    const next = members.map((person) => person.name);
    const fromIndex = next.indexOf(name);
    const targetIndex = next.indexOf(targetName);
    if (fromIndex < 0 || targetIndex < 0) return;
    next.splice(fromIndex, 1);
    next.splice(targetIndex, 0, name);
    onOrderChange(group, next);
  };
  const startDragging = (event: React.PointerEvent<HTMLButtonElement>, group: string, name: string) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingMember({ group, name });
  };
  const continueDragging = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingMember) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("tr[data-person-name]") as HTMLTableRowElement | null;
    if (!target || target.dataset.personGroup !== draggingMember.group || !target.dataset.personName) return;
    moveMember(draggingMember.group, draggingMember.name, target.dataset.personName);
  };
  const stopDragging = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDraggingMember(null);
  };
  const resetOrder = (group: string) => onOrderChange(group, []);
  return <section className="panel simple-panel personnel-panel"><div className="panel-head"><div><h2>团队人员池</h2><p>共 {personnel.length} 人 · 这里的人员顺序会同步到各组早报</p></div></div><div className="personnel-groups">{groups.map((group) => { const members = orderedMembers(group); const editing = editingGroup === group; return <section key={group} className={`personnel-group${editing ? " sorting" : ""}`}><div className="personnel-group-head"><h3>{group}</h3><div><span>{members.length} 人</span>{isAdmin && <button className="group-order-button" onClick={() => { setDraggingMember(null); setEditingGroup(editing ? null : group); }}>{editing ? "完成排序" : "调整顺序"}</button>}{isAdmin && editing && <button className="group-order-reset" onClick={() => resetOrder(group)}>恢复默认</button>}</div></div><div className="personnel-table-wrap"><table className="personnel-table"><thead><tr>{editing && <th className="personnel-order-col">拖动</th>}<th>姓名</th><th>等级</th><th>固定公休</th><th>状态</th></tr></thead><tbody>{members.map((person, index) => <tr key={person.id} data-person-name={person.name} data-person-group={group} className={draggingMember?.group === group && draggingMember.name === person.name ? "is-dragging" : ""}>{editing && <td className="personnel-order-col"><b>{index + 1}</b><button className="personnel-drag-handle" aria-label={`拖动${person.name}调整顺序`} onPointerDown={(event) => startDragging(event, group, person.name)} onPointerMove={continueDragging} onPointerUp={stopDragging} onPointerCancel={stopDragging}>⠿</button></td>}<td><strong>{person.name}</strong></td><td>{person.level || "—"}</td><td>{person.restDay || "未设置"}</td><td><span className="employment-status">{person.status}</span></td></tr>)}</tbody></table></div></section>; })}</div></section>;
}
