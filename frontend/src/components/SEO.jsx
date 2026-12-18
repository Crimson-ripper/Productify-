import { THEME_A } from "@/lib/features";
import { Helmet } from "react-helmet-async";
import { GZ_NAME, IS_PLAY, SITE_URL } from "@/lib/site";

export default function SEO({
  title = "Productify — Digital products and GPU rentals",
  description = "Productify is a marketplace for digital products and hourly GPU rentals. Buy software and templates from independent sellers, or rent a GPU by the hour.",
  path = "/",
  image,
  type = "website",
  jsonLd,
}) {
  const site = SITE_URL;
  const url = site + path;
  const img = image || `${site}/${THEME_A ? "og-cover-v3.jpg" : "og-cover-v2.jpg"}`;
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={IS_PLAY ? `${GZ_NAME} by Productify` : "Productify"} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={img} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={img} />
      {jsonLd && (
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      )}
    </Helmet>
  );
}
