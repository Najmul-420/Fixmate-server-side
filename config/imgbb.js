// ImgBB upload helper. Credentials are read from process.env only.
const IMGBB_ENDPOINT = "https://api.imgbb.com/1/upload";

export function isImgBBConfigured() {
  return Boolean(process.env.IMGBB_API_KEY);
}

export async function uploadImageBufferToImgBB(buffer, { name = "fixmate" } = {}) {
  const apiKey = process.env.IMGBB_API_KEY;

  if (!apiKey) {
    throw new Error("IMGBB_API_KEY is not configured.");
  }

  const formData = new FormData();
  formData.append("image", buffer.toString("base64"));
  formData.append("name", name);

  const response = await fetch(`${IMGBB_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    body: formData,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.success || !payload?.data) {
    const reason =
      typeof payload?.error?.message === "string"
        ? payload.error.message
        : "ImgBB upload failed.";
    throw new Error(reason);
  }

  const secureUrl =
    payload.data.display_url || payload.data.url || payload.data.image?.url;

  if (!secureUrl) {
    throw new Error("ImgBB did not return an image URL.");
  }

  return {
    secure_url: secureUrl,
    delete_url: payload.data.delete_url ?? null,
    provider: "imgbb",
  };
}
