import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { formatProductBreakdown } from "@/lib/productBreakdown";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const truck = await prisma.truck.findUnique({
    where: { id },
    include: { client: true },
  });

  if (!truck) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const now = new Date();
  const dateStr = now.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Bon de Chargement - ${truck.matricule}</title>
      <style>
        @page { size: A4; margin: 15mm; }
        * { box-sizing: border-box; }
        body {
          font-family: "Segoe UI", Arial, sans-serif;
          font-size: 11pt;
          color: #000;
          margin: 0;
          padding: 20px;
          line-height: 1.4;
        }
        .top-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          margin-bottom: 20px;
        }
        .logo-area {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .logo-text {
          font-size: 10pt;
          font-weight: bold;
          line-height: 1.2;
        }
        .logo-text span { display: block; }
        .doc-title {
          background: #000;
          color: #fff;
          padding: 8px 24px;
          font-size: 12pt;
          font-weight: bold;
          letter-spacing: 1px;
        }
        .info-row {
          display: flex;
          gap: 20px;
          margin-bottom: 15px;
        }
        .info-box {
          border: 1px solid #000;
          flex: 1;
        }
        .info-box-header {
          background: #000;
          color: #fff;
          padding: 4px 10px;
          font-size: 9pt;
          font-weight: bold;
          text-align: center;
          letter-spacing: 0.5px;
        }
        .info-box-body {
          padding: 10px;
          font-size: 10pt;
          min-height: 50px;
        }
        .client-box {
          border: 1px solid #000;
          flex: 1;
          padding: 10px;
          font-size: 10pt;
        }
        .client-box p { margin: 0 0 4px 0; }
        .refs-row {
          display: flex;
          gap: 15px;
          margin-bottom: 15px;
          align-items: flex-end;
        }
        .ref-item {
          text-align: center;
        }
        .ref-item label {
          display: block;
          font-size: 9pt;
          margin-bottom: 2px;
        }
        .ref-item .value {
          border: 1px solid #000;
          padding: 4px 12px;
          font-size: 10pt;
          min-width: 120px;
          display: inline-block;
        }
        .transport-row {
          display: flex;
          gap: 30px;
          align-items: center;
          margin-bottom: 15px;
          font-size: 10pt;
        }
        .transport-row .label {
          font-weight: normal;
        }
        .transport-row .value {
          border-bottom: 1px solid #000;
          min-width: 80px;
          display: inline-block;
          text-align: center;
          padding: 0 4px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 20px;
        }
        th {
          background: #000;
          color: #fff;
          font-size: 9pt;
          font-weight: bold;
          padding: 6px 8px;
          text-align: left;
          border: 1px solid #000;
        }
        td {
          font-size: 10pt;
          padding: 8px;
          border: 1px solid #000;
          vertical-align: top;
        }
        .remarks {
          margin-bottom: 30px;
        }
        .remarks label {
          font-size: 10pt;
          display: block;
          margin-bottom: 5px;
        }
        .remarks-line {
          border-bottom: 1px solid #000;
          height: 20px;
        }
        .signatures {
          display: flex;
          justify-content: space-between;
          margin-top: 60px;
          padding: 0 40px;
        }
        .signature-item {
          text-align: center;
          font-size: 10pt;
        }
        .signature-line {
          border-top: 1px solid #000;
          width: 150px;
          margin: 0 auto 5px;
          padding-top: 5px;
        }
        .page-footer {
          margin-top: 30px;
          font-size: 8pt;
          color: #666;
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="top-header">
        <div class="logo-area">
          <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAtcAAAEICAYAAACUDtg6AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAGHaVRYdFhNTDpjb20uYWRvYmUueG1wAAAAAAA8P3hwYWNrZXQgYmVnaW49J++7vycgaWQ9J1c1TTBNcENlaGlIenJlU3pOVGN6a2M5ZCc/Pg0KPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyI+PHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj48cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0idXVpZDpmYWY1YmRkNS1iYTNkLTExZGEtYWQzMS1kMzNkNzUxODJmMWIiIHhtbG5zOnRpZmY9Imh0dHA6Ly9ucy5hZG9iZS5jb20vdGlmZi8xLjAvIj48dGlmZjpPcmllbnRhdGlvbj4xPC90aWZmOk9yaWVudGF0aW9uPjwvcmRmOkRlc2NyaXB0aW9uPjwvcmRmOlJERj48L3g6eG1wbWV0YT4NCjw/eHBhY2tldCBlbmQ9J3cnPz4slJgLAABarElEQVR4Xu3dfXxcZ3kn/N91nyPJie1YeZXthEpO0gQoqR1oXqCAZDtOYJfdmG7DLi0QZ0vZ7tOGsYGW3Xa7trelW6BgDwlNX9gnNoFtS9qNA7ufQowsqdCSLKXYLIUtPGALEtuK82InTiJbc+7r+eO+73POHL3anjMaSb9vO2h05szRSJpYv7nmuq8DERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERER0dmQ4gaaX7p3DHTWarU1RnWNVe0EdI0mtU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" alt="Holcim" style="height:60px;width:auto;" />
          <div class="logo-text">
            <span>FlowGate</span>
            <span>Maroc</span>
          </div>
        </div>
        <div class="doc-title">BON DE CHARGEMENT</div>
      </div>

      <div class="info-row">
        <div class="info-box" style="flex: 0 0 45%;">
          <div class="info-box-header">LIEU DE DISTRIBUTION</div>
          <div class="info-box-body">Cimenterie d'Oujda</div>
        </div>
        <div class="client-box" style="flex: 0 0 50%;">
          <p><strong>${truck.client?.name || (truck as any).transporteur || "-"}</strong></p>
          <p>${(truck.client as any)?.address || ""}</p>
          <p>${(truck.client as any)?.city || ""}</p>
        </div>
      </div>

      <div class="refs-row">
        <div class="ref-item">
          <label>Bon de chargement</label>
          <div class="value">${truck.id.substring(0, 12).toUpperCase()}</div>
        </div>
        <div class="ref-item">
          <label>Bon de commande</label>
          <div class="value">${(truck as any).bonDeLogon || "&nbsp;"}</div>
        </div>
        <div class="ref-item">
          <label>Qualite</label>
          <div class="value">${(truck as any).quality || "&nbsp;"}</div>
        </div>
        <div class="ref-item">
          <label>Date</label>
          <div class="value">${dateStr}</div>
        </div>
      </div>

      <div class="transport-row">
        <span class="label">Transporteur:</span>
        <span style="flex: 1;"></span>
        <span class="label">N&deg; plaques:</span>
        <span class="value">${truck.matricule}</span>
        <span class="label">Tare:</span>
        <span class="value">${(truck as any).tare ? (truck as any).tare.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : "&nbsp;"}</span>
        <span class="label">Tonnes</span>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 12%;">Art</th>
            <th style="width: 40%;">Norme et d&eacute;signation</th>
            <th style="width: 15%;">Quantit&eacute;</th>
            <th style="width: 10%;">Unit&eacute;</th>
            <th style="width: 12%;">Circuit</th>
            <th style="width: 11%;">Tonnage</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${(truck as any).articleCode || "&nbsp;"}</td>
            <td>${truck.productType || (truck as any).quality}${formatProductBreakdown((truck as any).productBreakdown) ? " (" + formatProductBreakdown((truck as any).productBreakdown) + ")" : ""}</td>
            <td style="text-align: right;">${truck.quantity.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</td>
            <td>TNE</td>
            <td>${(truck as any).circuit || "&nbsp;"}</td>
            <td style="text-align: right;">${truck.weight ? truck.weight.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : "&nbsp;"}</td>
          </tr>
        </tbody>
      </table>

      <div class="remarks">
        <label>Remarque:</label>
        <div class="remarks-line">${truck.remarks || ""}</div>
      </div>

      <div class="signatures">
        <div class="signature-item">
          <div class="signature-line"></div>
          <span>(Chauffeur)</span>
        </div>
        <div class="signature-item">
          <div class="signature-line"></div>
          <span>(FlowGate)</span>
        </div>
      </div>

      <div class="page-footer">
        <p>Document g&eacute;n&eacute;r&eacute; le ${dateStr} &mdash; Syst&egrave;me de Gestion des Camions &mdash; FlowGate</p>
      </div>
    </body>
    </html>
  `;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html",
      "Content-Disposition": `attachment; filename="bon-chargement-${truck.matricule}.html"`,
    },
  });
}
