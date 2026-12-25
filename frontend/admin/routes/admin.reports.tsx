import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, EyeOff, Flag, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, PageHeader, Pager, Pill, Segmented, TableSkeleton } from "@admin/kit";

interface Person {
    id: string;
    name: string;
    email: string;
}

interface ReportedItem {
    target_type: "activity" | "comment" | "message" | "user";
    target_id: string;
    count: number;
    last_at: string;
    author: Person | null;
    text: string | null;
    has_image: boolean;
    content_status: "visible" | "hidden" | "removed" | "user";
    reports: { reason: string | null; reporter: Person | null; created_at: string }[];
}

type Status = "open" | "resolved";

const KIND = { activity: "Publicação", comment: "Comentário", message: "Mensagem", user: "Pessoa" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export const Route = createFileRoute("/admin/reports")({ component: ReportsPage });

function ReportsPage() {
    const [items, setItems] = useState<ReportedItem[]>([]);
    const [status, setStatus] = useState<Status>("open");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(1);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const data = await fetchAPI(`/admin/reports?${new URLSearchParams({ status, page: String(page) })}`);
            setItems(data.items);
            setPages(data.pages || 1);
        } catch {
            toast.error("Erro ao carregar as denúncias");
        } finally {
            setLoading(false);
        }
    }, [status, page]);

    useEffect(() => {
        void load();
    }, [load]);

    async function resolve(item: ReportedItem, action: "hide" | "keep") {
        setBusy(item.target_id);
        try {
            const res = await fetchAPI(`/admin/reports/${item.target_type}/${item.target_id}`, { method: "PUT", body: JSON.stringify({ action }) });
            toast.success(res.msg);
            await load();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Não foi possível concluir");
        } finally {
            setBusy(null);
        }
    }

    return (
        <>
            <PageHeader title="Denúncias" description="O que as pessoas denunciaram na comunidade. Com três denúncias, o conteúdo sai do ar até você decidir." />
            <Segmented
                label="Situação"
                value={status}
                onChange={(value) => {
                    setPage(1);
                    setStatus(value);
                }}
                options={[
                    { value: "open", label: "Abertas" },
                    { value: "resolved", label: "Resolvidas" },
                ]}
            />
            <div className="overflow-hidden rounded-[var(--radius-lg)] bg-sunken">
                {loading && !items.length ? (
                    <TableSkeleton />
                ) : !items.length ? (
                    <EmptyState icon={Flag} title={status === "open" ? "Nenhuma denúncia aberta" : "Nada resolvido ainda"} />
                ) : (
                    <ul className="divide-y divide-line">
                        {items.map((item) => (
                            <li key={`${item.target_type}-${item.target_id}`} className="grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
                                <div className="min-w-0 space-y-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Pill tone="inverse">{KIND[item.target_type]}</Pill>
                                        <Pill tone="danger">{item.count === 1 ? "1 denúncia" : `${item.count} denúncias`}</Pill>
                                        {item.content_status === "hidden" ? <Pill>Fora do ar</Pill> : null}
                                        {item.content_status === "removed" ? <Pill>Já apagado</Pill> : null}
                                        <span className="text-xs text-muted-foreground tabular">{when(item.last_at)}</span>
                                    </div>
                                    {item.author ? (
                                        <div className="flex items-center gap-3">
                                            <Avatar name={item.author.name} size={32} />
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold">{item.author.name}</p>
                                                <p className="truncate text-xs text-muted-foreground">{item.author.email}</p>
                                            </div>
                                        </div>
                                    ) : null}
                                    {item.text ? <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p> : null}
                                    {item.has_image ? <ReportImage item={item} /> : null}
                                    <ul className="space-y-1 text-xs text-muted-foreground">
                                        {item.reports.map((report, i) => (
                                            <li key={i}>
                                                {report.reporter?.name ?? "Conta removida"}: {report.reason || "sem motivo escrito"}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                <div className="flex flex-wrap items-start gap-2 lg:flex-col">
                                    {item.target_type === "user" ? (
                                        <Button variant="outline" asChild>
                                            <Link to="/admin/users">Abrir usuários</Link>
                                        </Button>
                                    ) : item.content_status === "visible" ? (
                                        <Button variant="destructive" disabled={busy !== null} onClick={() => resolve(item, "hide")}>
                                            <EyeOff /> Tirar do ar
                                        </Button>
                                    ) : item.content_status === "hidden" && status === "open" ? (
                                        <Button variant="destructive" disabled={busy !== null} onClick={() => resolve(item, "hide")}>
                                            <EyeOff /> Manter fora do ar
                                        </Button>
                                    ) : null}
                                    {status === "open" || item.content_status === "hidden" ? (
                                        <Button variant="outline" disabled={busy !== null} onClick={() => resolve(item, "keep")}>
                                            <Check /> {item.content_status === "hidden" ? "Voltar ao ar" : item.content_status === "visible" ? "Manter no ar" : "Marcar como resolvida"}
                                        </Button>
                                    ) : null}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                {!loading && items.length > 0 ? <Pager page={page} pages={pages} onChange={setPage} /> : null}
            </div>
        </>
    );
}

/** Loaded on request: a reported photo may be something nobody wants to open by accident. */
function ReportImage({ item }: { item: ReportedItem }) {
    const [src, setSrc] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    if (src) return <img src={src} alt="Foto denunciada" className="max-h-80 rounded-[var(--radius-md)]" />;
    return (
        <Button
            variant="outline"
            size="sm"
            onClick={() =>
                fetchAPI(`/admin/reports/${item.target_type}/${item.target_id}/image`)
                    .then((data) => setSrc(data.url || data.data_uri))
                    .catch(() => setFailed(true))
            }
        >
            <ImageIcon /> {failed ? "Foto indisponível" : "Ver foto"}
        </Button>
    );
}
