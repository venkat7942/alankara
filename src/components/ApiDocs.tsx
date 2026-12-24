"use client";
import { useEffect, useRef, useState } from "react";
import "swagger-ui-dist/swagger-ui.css";
/** Swagger UI, served from our own site. It loads only on this page. Trying a request out is off: it would change real records. */
export default function ApiDocs() {
  const box = useRef<HTMLDivElement>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    import("swagger-ui-dist/swagger-ui-es-bundle.js")
      .then(({ default: SwaggerUI }) =>
        SwaggerUI({
          url: "/api/v1/openapi.json",
          domNode: box.current,
          supportedSubmitMethods: [],
          docExpansion: "none",
          defaultModelsExpandDepth: -1,
        }),
      )
      .catch(() => setFailed(true));
  }, []);
  return failed ? <p className="error">The reference could not be loaded. Reload the page.</p> : <div ref={box} />;
}
