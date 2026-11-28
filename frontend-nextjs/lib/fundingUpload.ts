import { apiFetch } from "@/lib/api";

export interface S3UploadResult {
    public_url: string;
    object_key: string;
}

/**
 * Upload a compliance document, pitch deck, wire receipt, or milestone proof
 * directly to AWS S3 using the backend's presigned POST generator.
 */
export async function uploadFundingDocumentToS3(file: File): Promise<S3UploadResult> {
    const contentType = file.type || "application/pdf";
    const presign = await apiFetch("/funding/upload-url", {
        method: "POST",
        body: JSON.stringify({
            file_name: file.name,
            content_type: contentType,
        }),
    });

    const formData = new FormData();
    Object.entries(presign.fields as Record<string, string>).forEach(([k, v]) => {
        formData.append(k, v);
    });
    formData.append("file", file);

    const s3Resp = await fetch(presign.url, {
        method: "POST",
        body: formData,
    });

    if (!s3Resp.ok) {
        const text = await s3Resp.text().catch(() => "");
        throw new Error(`S3 upload failed (${s3Resp.status}): ${text || "Check bucket CORS/permissions"}`);
    }

    return {
        public_url: presign.public_url,
        object_key: presign.object_key,
    };
}

export function formatINR(amount: number | undefined | null): string {
    const val = Number(amount || 0);
    if (val >= 10_000_000) return `₹${(val / 10_000_000).toFixed(2)} Cr`;
    if (val >= 100_000) return `₹${(val / 100_000).toFixed(2)} L`;
    return `₹${val.toLocaleString("en-IN")}`;
}
