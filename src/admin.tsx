import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { BarChart3, Boxes, LogOut, Search, ShieldCheck, ShoppingBag, Users } from "lucide-react";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

type View = "dashboard" | "orders" | "catalog" | "customers" | "reports" | "team";
type Dashboard = {
  totalOrders: number;
  todayRevenuePaise: number;
  pendingOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  popularProducts: Array<{ name: string; quantitySold: number }>;
};
type AdminOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  customer: { name: string; mobile: string };
  totalPaise: number;
  createdAt: string;
};
type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
};
type Variant = {
  id?: string;
  sku?: string | null;
  name: string;
  portionDescription: string | null;
  pricePaise: number;
  isAvailable: boolean;
  trackInventory: boolean;
  inventoryQuantity: number | null;
};
type Product = {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  description: string;
  dietary_type: "veg" | "non_veg" | "egg" | "unspecified";
  ingredients: string[];
  allergen_information: string[];
  image_url: string | null;
  is_active: boolean;
  is_available: boolean;
  sort_order: number;
  variants: Variant[];
};
type Customer = {
  id: string;
  full_name: string;
  mobile_e164: string;
  email: string | null;
  order_count: string;
};
type AdminUser = {
  id: string;
  auth_user_id: string;
  full_name: string;
  email: string | null;
  role: "owner" | "manager" | "kitchen" | "support";
  is_active: boolean;
};
type DraftVariant = {
  id?: string;
  sku?: string | null;
  name: string;
  portionDescription: string;
  price: string;
  isAvailable: boolean;
  trackInventory: boolean;
  inventoryQuantity: string;
};
type ProductDraft = {
  categoryId: string;
  slug: string;
  name: string;
  description: string;
  dietaryType: Product["dietary_type"];
  imageUrl: string;
  ingredients: string[];
  allergenInformation: string[];
  isActive: boolean;
  isAvailable: boolean;
  variants: DraftVariant[];
};

const statusTransitions: Record<string, string[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup"],
  ready_for_pickup: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};
const emptyDraft: ProductDraft = {
  categoryId: "",
  slug: "",
  name: "",
  description: "",
  dietaryType: "unspecified",
  imageUrl: "",
  ingredients: [],
  allergenInformation: [],
  isActive: false,
  isAvailable: false,
  variants: [{
    name: "Regular",
    portionDescription: "",
    price: "",
    isAvailable: false,
    trackInventory: false,
    inventoryQuantity: "",
  }],
};

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false);
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setCheckingSession(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setError("");
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !apiBaseUrl) return;
    setBusy(true);
    setError("");
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (authError) {
      setError(authError.message);
      return;
    }
    setSession(data.session);
    setPassword("");
  }

  async function signOut() {
    if (!supabase) return;
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError(authError.message);
    else setSession(null);
  }

  if (!supabase || !apiBaseUrl) {
    return (
      <AdminFrame>
        <AdminMessage
          title="Admin setup required"
          message="Configure VITE_API_BASE_URL, VITE_SUPABASE_URL, and VITE_SUPABASE_ANON_KEY in the frontend deployment environment. These are public client settings; never put service-role keys or payment secrets here."
        />
      </AdminFrame>
    );
  }

  if (checkingSession) {
    return <AdminFrame><p className="admin-muted">Checking your sign-in…</p></AdminFrame>;
  }

  if (!session) {
    return (
      <AdminFrame>
        <form className="admin-login" onSubmit={signIn}>
          <ShieldCheck size={26} />
          <p className="admin-eyebrow">MANA RUCHULU · STAFF PORTAL</p>
          <h1>Admin sign in</h1>
          <label>Email<input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <button className="button button-dark button-full" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
          <p className="admin-muted">Only accounts provisioned as active admins can access the dashboard.</p>
        </form>
      </AdminFrame>
    );
  }

  return (
    <AdminFrame>
      <AdminConsole session={session} onSignOut={signOut} authError={error} />
    </AdminFrame>
  );
}

function AdminConsole({
  session,
  onSignOut,
  authError,
}: {
  session: Session;
  onSignOut: () => void;
  authError: string;
}) {
  const [view, setView] = useState<View>("dashboard");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [adminRole, setAdminRole] = useState("");
  const [newAdmin, setNewAdmin] = useState({ authUserId: "", fullName: "", role: "manager" as AdminUser["role"] });
  const [reportRows, setReportRows] = useState<Array<Record<string, string>>>([]);
  const [query, setQuery] = useState("");
  const [reportFrom, setReportFrom] = useState(() => daysAgo(30));
  const [reportTo, setReportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState({ name: "", slug: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(authError);
  const [notice, setNotice] = useState("");

  const request = useCallback(async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(`${apiBaseUrl}/api/v1/admin${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
    const payload: unknown = response.status === 204 ? null : await response.json();
    if (!response.ok) {
      const message = isRecord(payload) && isRecord(payload.error) && typeof payload.error.message === "string"
        ? payload.error.message
        : "The request could not be completed.";
      throw new Error(message);
    }
    return payload as T;
  }, [session.access_token]);

  const loadView = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (view === "dashboard") {
        const result = await request<{ dashboard: Dashboard }>("/dashboard");
        setDashboard(result.dashboard);
      } else if (view === "orders") {
        const result = await request<{ orders: AdminOrder[] }>("/orders?limit=50");
        setOrders(result.orders);
      } else if (view === "catalog") {
        const [categoryResult, productResult] = await Promise.all([
          request<{ categories: Category[] }>("/categories"),
          request<{ products: Product[] }>("/products"),
        ]);
        setCategories(categoryResult.categories);
        setProducts(productResult.products);
      } else if (view === "customers" && query.trim()) {
        const result = await request<{ customers: Customer[] }>(`/customers?search=${encodeURIComponent(query.trim())}`);
        setCustomers(result.customers);
      } else if (view === "reports") {
        const range = `from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`;
        const result = await request<{ sales: Array<Record<string, string>> }>(`/reports/sales?${range}`);
        setReportRows(result.sales);
      } else if (view === "team") {
        const result = await request<{ admins: AdminUser[] }>("/users");
        setAdmins(result.admins);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The request could not be completed.");
    } finally {
      setLoading(false);
    }
  }, [view, query, reportFrom, reportTo, request]);

  useEffect(() => {
    void request<{ role: string }>("/me")
      .then((result) => setAdminRole(result.role))
      .catch((roleError: unknown) => setError(roleError instanceof Error ? roleError.message : "Could not load admin role."));
  }, [request]);

  useEffect(() => {
    if (view !== "customers" || !query.trim()) {
      void loadView();
      return;
    }
    const timeout = window.setTimeout(() => void loadView(), 250);
    return () => window.clearTimeout(timeout);
  }, [loadView, view, query]);

  const navigation = useMemo(() => {
    const items: Array<{ key: View; label: string; icon: typeof BarChart3 }> = [
      { key: "dashboard", label: "Overview", icon: BarChart3 },
      { key: "orders", label: "Orders", icon: ShoppingBag },
      { key: "catalog", label: "Menu", icon: Boxes },
      { key: "customers", label: "Customers", icon: Users },
      { key: "reports", label: "Reports", icon: BarChart3 },
    ];
    if (adminRole === "owner") items.push({ key: "team", label: "Team", icon: ShieldCheck });
    return items;
  }, [adminRole]);

  async function updateOrderStatus(orderId: string, status: string) {
    setError("");
    setNotice("");
    try {
      await request(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice("Order status updated.");
      await loadView();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update order.");
    }
  }

  async function collectCash(order: AdminOrder) {
    if (!window.confirm(`Confirm that cash was collected for ${order.orderNumber}?`)) return;
    setError("");
    try {
      await request(`/orders/${order.id}/collect-cash`, {
        method: "POST",
        body: JSON.stringify({ collected: true }),
      });
      setNotice("COD payment recorded as collected.");
      await loadView();
    } catch (collectionError) {
      setError(collectionError instanceof Error ? collectionError.message : "Could not record cash collection.");
    }
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await request("/categories", {
        method: "POST",
        body: JSON.stringify({ ...categoryDraft, isActive: false }),
      });
      setCategoryDraft({ name: "", slug: "" });
      setNotice("Category created. Activate it when its business details are verified.");
      await loadView();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not create category.");
    }
  }

  function editProduct(product: Product) {
    setEditingProduct(product.id);
    setDraft({
      categoryId: product.category_id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      dietaryType: product.dietary_type,
      imageUrl: product.image_url ?? "",
      ingredients: product.ingredients,
      allergenInformation: product.allergen_information,
      isActive: product.is_active,
      isAvailable: product.is_available,
      variants: product.variants.map((variant) => ({
        ...variant,
        portionDescription: variant.portionDescription ?? "",
        price: (variant.pricePaise / 100).toFixed(2),
        inventoryQuantity: variant.inventoryQuantity === null ? "" : String(variant.inventoryQuantity),
      })),
    });
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      const variants = draft.variants.map((variant) => {
        if (!/^\d+(?:\.\d{1,2})?$/.test(variant.price)) throw new Error("Prices must use rupees with at most two decimal places.");
        const pricePaise = Math.round(Number(variant.price) * 100);
        const inventoryQuantity = variant.inventoryQuantity === "" ? null : Number(variant.inventoryQuantity);
        if (variant.trackInventory && (inventoryQuantity === null || !Number.isSafeInteger(inventoryQuantity))) {
          throw new Error("Tracked stock requires a whole-number quantity.");
        }
        return {
          id: variant.id,
          sku: variant.sku ?? undefined,
          name: variant.name,
          portionDescription: variant.portionDescription || null,
          pricePaise,
          isAvailable: variant.isAvailable,
          trackInventory: variant.trackInventory,
          inventoryQuantity,
        };
      });
      const body = {
        categoryId: draft.categoryId,
        slug: draft.slug,
        name: draft.name,
        description: draft.description,
        dietaryType: draft.dietaryType,
        ingredients: draft.ingredients,
        allergenInformation: draft.allergenInformation,
        imageUrl: draft.imageUrl || null,
        isActive: draft.isActive,
        isAvailable: draft.isAvailable,
        sortOrder: 0,
        variants,
      };
      await request(editingProduct ? `/products/${editingProduct}` : "/products", {
        method: editingProduct ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      setDraft(emptyDraft);
      setEditingProduct(null);
      setNotice("Product saved.");
      await loadView();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save product.");
    }
  }

  async function deactivateProduct(productId: string) {
    if (!window.confirm("Deactivate this product? It will disappear from the customer menu.")) return;
    setError("");
    try {
      await request(`/products/${productId}`, { method: "DELETE" });
      setNotice("Product deactivated.");
      await loadView();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not deactivate product.");
    }
  }

  async function toggleCategory(category: Category) {
    setError("");
    try {
      await request(`/categories/${category.id}`, {
        method: "PUT",
        body: JSON.stringify({
          slug: category.slug,
          name: category.name,
          description: category.description,
          sortOrder: category.sort_order,
          isActive: !category.is_active,
        }),
      });
      setNotice(`Category ${category.is_active ? "hidden" : "activated"}.`);
      await loadView();
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Could not update category.");
    }
  }

  async function downloadCsv() {
    try {
      const url = `${apiBaseUrl}/api/v1/admin/reports/orders.csv?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!response.ok) throw new Error("Could not export this report.");
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `mana-ruchulu-orders-${reportFrom}-to-${reportTo}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not export this report.");
    }
  }

  async function addAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await request("/users", { method: "POST", body: JSON.stringify(newAdmin) });
      setNewAdmin({ authUserId: "", fullName: "", role: "manager" });
      setNotice("Admin access granted.");
      await loadView();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not add admin.");
    }
  }

  async function updateAdminRole(adminId: string, role: AdminUser["role"]) {
    setError("");
    try {
      await request(`/users/${adminId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
      setNotice("Admin role updated.");
      await loadView();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update admin role.");
    }
  }

  async function updateAdminActive(adminId: string, isActive: boolean) {
    setError("");
    try {
      await request(`/users/${adminId}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) });
      setNotice(`Admin account ${isActive ? "activated" : "deactivated"}.`);
      await loadView();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update admin account.");
    }
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="#admin"><span>म</span><strong>Mana Ruchulu<small>STAFF PORTAL</small></strong></a>
        <nav aria-label="Admin sections">
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} className={view === key ? "admin-nav active" : "admin-nav"} onClick={() => setView(key)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </nav>
        <button className="admin-signout" onClick={onSignOut}><LogOut size={16} />Sign out</button>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <div><p className="admin-eyebrow">MANA RUCHULU · OPERATIONS</p><h1>{navigation.find((item) => item.key === view)?.label}</h1></div>
          <span className="admin-account">{session.user.email}</span>
        </header>
        {(error || authError) && <p className="admin-banner error" role="alert">{error || authError}</p>}
        {notice && <p className="admin-banner success" role="status">{notice}</p>}
        {loading && <p className="admin-muted">Loading current data…</p>}
        {view === "dashboard" && <DashboardView data={dashboard} />}
        {view === "orders" &&                 <OrdersView orders={orders} role={adminRole} onUpdate={updateOrderStatus} onCollectCash={collectCash} />}
        {view === "catalog" && (
          <CatalogView
            categories={categories}
            products={products}
            draft={draft}
            setDraft={setDraft}
            editingProduct={editingProduct}
            onEdit={editProduct}
            onSave={saveProduct}
            onCancel={() => { setEditingProduct(null); setDraft(emptyDraft); }}
            onDeactivate={deactivateProduct}
            onToggleCategory={toggleCategory}
            categoryDraft={categoryDraft}
            setCategoryDraft={setCategoryDraft}
            onSaveCategory={saveCategory}
          />
        )}
        {view === "customers" && (
          <section className="admin-panel">
            <label className="admin-search"><Search size={17} /><input placeholder="Search a customer name or mobile…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            <CustomersView customers={customers} />
          </section>
        )}
        {view === "reports" && (
          <section className="admin-panel">
            <div className="admin-report-filters">
              <label>From<input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label>
              <label>To<input type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label>
              <button className="button button-dark" onClick={downloadCsv}>Export orders CSV</button>
            </div>
            <div className="admin-table-wrap"><table><thead><tr><th>Date</th><th>Orders</th><th>Cancelled</th><th>Revenue (INR)</th></tr></thead><tbody>
              {reportRows.map((row) => <tr key={row.business_date}><td>{row.business_date}</td><td>{row.order_count}</td><td>{row.cancelled_count}</td><td>{formatPaise(Number(row.revenue_paise))}</td></tr>)}
              {!reportRows.length && !loading && <tr><td colSpan={4}>No report rows for this period.</td></tr>}
            </tbody></table></div>
          </section>
        )}
        {view === "team" && adminRole === "owner" && (
          <section className="admin-panel">
            <h2>Staff access</h2>
            <p className="admin-muted">Staff must first register with Supabase Auth. Use their Supabase user UUID to grant a role.</p>
            <form className="admin-team-form" onSubmit={addAdmin}>
              <label>Supabase user UUID<input required pattern="[0-9a-fA-F-]{36}" value={newAdmin.authUserId} onChange={(event) => setNewAdmin({ ...newAdmin, authUserId: event.target.value })} /></label>
              <label>Name<input required value={newAdmin.fullName} onChange={(event) => setNewAdmin({ ...newAdmin, fullName: event.target.value })} /></label>
              <label>Role<select value={newAdmin.role} onChange={(event) => setNewAdmin({ ...newAdmin, role: event.target.value as AdminUser["role"] })}><option value="manager">Manager</option><option value="kitchen">Kitchen</option><option value="support">Support</option><option value="owner">Owner</option></select></label>
              <button className="button button-dark">Grant access</button>
            </form>
            <div className="admin-table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead><tbody>
              {admins.map((admin) => <tr key={admin.id}>
                <td>{admin.full_name}<small>{admin.auth_user_id}</small></td>
                <td>{admin.email ?? "—"}</td>
                <td><select aria-label={`Role for ${admin.full_name}`} value={admin.role} onChange={(event) => updateAdminRole(admin.id, event.target.value as AdminUser["role"])}>{["owner", "manager", "kitchen", "support"].map((role) => <option value={role} key={role}>{role}</option>)}</select></td>
                <td><input aria-label={`Active access for ${admin.full_name}`} type="checkbox" checked={admin.is_active} onChange={(event) => updateAdminActive(admin.id, event.target.checked)} /></td>
              </tr>)}
            </tbody></table></div>
          </section>
        )}
      </main>
    </div>
  );
}

function DashboardView({ data }: { data: Dashboard | null }) {
  if (!data) return <p className="admin-muted">No dashboard data loaded.</p>;
  const cards = [
    ["All orders", data.totalOrders],
    ["Today's revenue", formatPaise(data.todayRevenuePaise)],
    ["Pending", data.pendingOrders],
    ["Delivered", data.deliveredOrders],
    ["Cancelled", data.cancelledOrders],
  ];
  return (
    <section>
      <div className="admin-stat-grid">{cards.map(([label, value]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <div className="admin-panel"><h2>Popular products</h2>{data.popularProducts.length
        ? <ol className="admin-popular">{data.popularProducts.map((item) => <li key={item.name}><span>{item.name}</span><strong>{item.quantitySold} sold</strong></li>)}
          </ol>
        : <p className="admin-muted">No order data to show yet.</p>}</div>
    </section>
  );
}

function OrdersView({
  orders,
  role,
  onUpdate,
  onCollectCash,
}: {
  orders: AdminOrder[];
  role: string;
  onUpdate: (id: string, status: string) => void;
  onCollectCash: (order: AdminOrder) => void;
}) {
  return (
    <section className="admin-panel">
      <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Payment</th><th>Status</th><th>Update</th><th>Collection</th></tr></thead><tbody>
        {orders.map((order) => <tr key={order.id}>
          <td><strong>{order.orderNumber}</strong><small>{new Date(order.createdAt).toLocaleString("en-IN")}</small></td>
          <td>{order.customer.name}<small>{order.customer.mobile}</small></td>
          <td>{formatPaise(order.totalPaise)}</td>
          <td>{order.paymentMethod}<small>{order.paymentStatus}</small></td>
          <td><span className={`admin-status ${order.status}`}>{order.status.replace(/_/g, " ")}</span></td>
          <td><select aria-label={`Update status for ${order.orderNumber}`} value={order.status} onChange={(event) => onUpdate(order.id, event.target.value)}>
            {availableStatuses(role, order.status).map((status) => <option value={status} key={status}>{status.replace(/_/g, " ")}</option>)}
          </select></td>
          <td>{order.paymentMethod === "cod" && order.paymentStatus !== "paid" &&
            ["out_for_delivery", "delivered"].includes(order.status) &&
            ["owner", "manager", "support"].includes(role)
              ? <button className="admin-text-button" onClick={() => onCollectCash(order)}>Record cash</button>
              : "—"}</td>
        </tr>)}
        {!orders.length && <tr><td colSpan={7}>No orders found.</td></tr>}
      </tbody></table></div>
    </section>
  );
}

function availableStatuses(role: string, currentStatus: string): string[] {
  if (role === "owner" || role === "manager") {
    return [currentStatus, ...(statusTransitions[currentStatus] ?? [])];
  }
  const allowed = role === "kitchen"
    ? ["preparing", "ready_for_pickup"]
    : role === "support"
      ? ["confirmed", "cancelled"]
      : [];
  return [currentStatus, ...(statusTransitions[currentStatus] ?? []).filter((status) => allowed.includes(status))];
}

function CatalogView({
  categories,
  products,
  draft,
  setDraft,
  editingProduct,
  onEdit,
  onSave,
  onCancel,
  onDeactivate,
  onToggleCategory,
  categoryDraft,
  setCategoryDraft,
  onSaveCategory,
}: {
  categories: Category[];
  products: Product[];
  draft: ProductDraft;
  setDraft: (draft: ProductDraft) => void;
  editingProduct: string | null;
  onEdit: (product: Product) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  onDeactivate: (productId: string) => void;
  onToggleCategory: (category: Category) => void;
  categoryDraft: { name: string; slug: string };
  setCategoryDraft: (draft: { name: string; slug: string }) => void;
  onSaveCategory: (event: FormEvent<HTMLFormElement>) => void;
}) {
  function updateVariant(index: number, patch: Partial<DraftVariant>) {
    setDraft({
      ...draft,
      variants: draft.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, ...patch } : variant,
      ),
    });
  }

  return (
    <div className="admin-catalog-layout">
      <section className="admin-panel">
        <div className="admin-panel-heading"><h2>Menu items</h2><span>{products.length} total</span></div>
        <div className="admin-table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>State</th><th>Actions</th></tr></thead><tbody>
          {products.map((product) => <tr key={product.id}>
            <td><strong>{product.name}</strong><small>{product.slug}</small></td>
            <td>{categories.find((category) => category.id === product.category_id)?.name ?? "—"}</td>
            <td>{product.variants.map((variant) => `${variant.name}: ${formatPaise(variant.pricePaise)}`).join(", ")}</td>
            <td>{product.is_active && product.is_available ? "Live" : "Hidden"}</td>
            <td><div className="admin-actions"><button onClick={() => onEdit(product)}>Edit</button><button onClick={() => onDeactivate(product.id)}>Deactivate</button></div></td>
          </tr>)}
          {!products.length && <tr><td colSpan={5}>No products configured.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="admin-panel admin-edit-panel">
        <h2>{editingProduct ? "Edit product" : "Add product"}</h2>
        <p className="admin-muted">New items default to hidden until the menu and business details are verified.</p>
        {!categories.length && <p className="admin-banner error">Create a category before adding products.</p>}
        <form className="admin-form" onSubmit={onSave}>
          <label>Category<select required value={draft.categoryId} onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}><option value="">Select category</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
          <label>Product name<input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label>URL slug<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} /></label>
          <label>Description<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          <label>Dietary type<select value={draft.dietaryType} onChange={(event) => setDraft({ ...draft, dietaryType: event.target.value as Product["dietary_type"] })}><option value="unspecified">Unspecified</option><option value="veg">Vegetarian</option><option value="non_veg">Non-vegetarian</option><option value="egg">Egg</option></select></label>
          <label>Image URL (HTTPS)<input type="url" value={draft.imageUrl} onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })} /></label>
          <fieldset><legend>Portions & pricing</legend>{draft.variants.map((variant, index) => <div className="admin-variant" key={variant.id ?? index}>
            <label>Variant name<input required value={variant.name} onChange={(event) => updateVariant(index, { name: event.target.value })} /></label>
            <label>Price (₹)<input required inputMode="decimal" value={variant.price} onChange={(event) => updateVariant(index, { price: event.target.value })} /></label>
            <label>Portion<input value={variant.portionDescription} onChange={(event) => updateVariant(index, { portionDescription: event.target.value })} /></label>
            <label className="admin-check"><input type="checkbox" checked={variant.isAvailable} onChange={(event) => updateVariant(index, { isAvailable: event.target.checked })} />Available</label>
            <label className="admin-check"><input type="checkbox" checked={variant.trackInventory} onChange={(event) => updateVariant(index, { trackInventory: event.target.checked })} />Track stock</label>
            {variant.trackInventory && <label>Stock quantity<input type="number" min="0" step="1" value={variant.inventoryQuantity} onChange={(event) => updateVariant(index, { inventoryQuantity: event.target.value })} /></label>}
          </div>)}
            <button type="button" className="admin-text-button" onClick={() => setDraft({ ...draft, variants: [...draft.variants, { name: "", portionDescription: "", price: "", isAvailable: false, trackInventory: false, inventoryQuantity: "" }] })}>+ Add portion</button>
          </fieldset>
          <label className="admin-check"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })} />Active</label>
          <label className="admin-check"><input type="checkbox" checked={draft.isAvailable} onChange={(event) => setDraft({ ...draft, isAvailable: event.target.checked })} />Available for ordering</label>
          <div className="admin-form-actions"><button className="button button-dark" disabled={!categories.length}>Save product</button>{editingProduct && <button type="button" className="admin-text-button" onClick={onCancel}>Cancel</button>}</div>
        </form>
        <hr />
        <h3>Categories</h3>
        <div className="admin-category-list">{categories.map((category) => <div key={category.id}>
          <span>{category.name}<small>{category.slug}</small></span>
          <button type="button" className="admin-text-button" onClick={() => onToggleCategory(category)}>{category.is_active ? "Hide" : "Activate"}</button>
        </div>)}</div>
        <hr />
        <h3>Create category</h3>
        <form className="admin-category-form" onSubmit={onSaveCategory}>
          <label>Name<input required value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} /></label>
          <label>Slug<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={categoryDraft.slug} onChange={(event) => setCategoryDraft({ ...categoryDraft, slug: event.target.value })} /></label>
          <button className="button button-dark">Add hidden category</button>
        </form>
      </section>
    </div>
  );
}

function CustomersView({ customers }: { customers: Customer[] }) {
  return <div className="admin-table-wrap"><table><thead><tr><th>Customer</th><th>Mobile</th><th>Email</th><th>Orders</th></tr></thead><tbody>
    {customers.map((customer) => <tr key={customer.id}><td>{customer.full_name}</td><td>{customer.mobile_e164}</td><td>{customer.email ?? "—"}</td><td>{customer.order_count}</td></tr>)}
    {!customers.length && <tr><td colSpan={4}>Search to find a customer.</td></tr>}
  </tbody></table></div>;
}

function AdminFrame({ children }: { children: ReactNode }) {
  return <div className="admin-page"><div className="admin-frame">{children}</div></div>;
}

function AdminMessage({ title, message }: { title: string; message: string }) {
  return <section className="admin-message"><ShieldCheck size={28} /><h1>{title}</h1><p>{message}</p></section>;
}

function formatPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
