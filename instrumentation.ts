/** Next.js sunucu açılış kancası: veritabanını hazırlar ve config/ dosyalarını yükler. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { requireGate } = await import("./lib/studio/gate");
  requireGate();
  const { bootstrap } = await import("./lib/bootstrap");
  const state = bootstrap();
  if (state.ok) {
    const r = state.result;
    console.log(
      `[Stüdyo OS] Hazır — ${r.agentsUpserted} ajan, ${r.config.agents.departments.length} departman, ` +
        `${Object.keys(r.config.mcp.mcpServers).length} MCP sunucusu yüklendi.`,
    );
  } else {
    console.error(`[Stüdyo OS] Başlatma hatası:\n${state.error}`);
  }
}
