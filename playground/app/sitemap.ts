import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://evallens.dev";
  return [
    { url: `${base}/`, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${base}/blog`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/chat`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/evals`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/data`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/traces`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/privacy`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/terms`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
  ];
}
