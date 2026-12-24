import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Notice } from "@/components/ui/Notice";
import { api, messageOf } from "@/lib/api";
import type { OwnerSpace } from "@/lib/types";
import { Studio } from "./Studio";

export default function EditSpace() {
  const id = useSearchParams()[0].get("id") ?? "", [space, set] = useState<OwnerSpace | null | undefined>(undefined), [error, setError] = useState("");
  useEffect(() => { api.space(id).then(set, (e) => setError(messageOf(e))); }, [id]);
  if (space) return <Studio initialEvent={space.event} existing={space} />;
  if (error || space === null) return <Notice title="This didn’t load"><p>{error || "It may belong to another account, or it was deleted."}</p><Link to="/my/" className="tag mt-6">My spaces</Link></Notice>;
  return <div className="min-h-dvh" aria-busy="true" />;
}
