const sourceText = document.querySelector("#sourceText");
const parseButton = document.querySelector("#parseButton");
const clearSourceButton = document.querySelector("#clearSourceButton");
const sampleButton = document.querySelector("#sampleButton");
const pdfInput = document.querySelector("#pdfInput");
const pdfInfo = document.querySelector("#pdfInfo");
const extractPdfButton = document.querySelector("#extractPdfButton");
const rowsBody = document.querySelector("#rowsBody");
const rowCount = document.querySelector("#rowCount");
const addRowButton = document.querySelector("#addRowButton");
const exportPreset = document.querySelector("#exportPreset");
const templateField = document.querySelector("#templateField");
const labelTemplate = document.querySelector("#labelTemplate");
const fileName = document.querySelector("#fileName");
const downloadButton = document.querySelector("#downloadButton");
const downloadCsvButton = document.querySelector("#downloadCsvButton");
const copyCsvButton = document.querySelector("#copyCsvButton");
const statusPill = document.querySelector("#statusPill");

let rows = [];

window.addEventListener("load", () => setStatus("Ready"));

sampleButton.addEventListener("click", () => {
  sourceText.value = `1. Aisyah - 4 meter
2. Kumar | 3.5m
3. Mei Ling, 4 meter
4. Cikgu Rosli 4m
5. Nurul`;
});

clearSourceButton.addEventListener("click", () => {
  sourceText.value = "";
});

parseButton.addEventListener("click", () => {
  const parsed = parseList(sourceText.value);
  if (!parsed.length) {
    setStatus("No names found", true);
    return;
  }
  rows = parsed;
  renderRows();
  setStatus(`${rows.length} names ready`);
});

pdfInput.addEventListener("change", () => {
  const file = pdfInput.files?.[0];
  pdfInfo.textContent = file ? `${file.name} · ${formatBytes(file.size)}` : "No PDF selected";
  extractPdfButton.disabled = !file;
});

extractPdfButton.addEventListener("click", async () => {
  const file = pdfInput.files?.[0];
  if (!file) return;

  setBusy(true, "Reading PDF...");
  try {
    const text = await extractPdfText(file);
    sourceText.value = text;
    rows = parseList(text);
    renderRows();
    setStatus(`${rows.length} names from PDF`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

addRowButton.addEventListener("click", () => {
  rows.push({ name: "", meter: "" });
  renderRows();
  rowsBody.querySelector("tr:last-child input")?.focus();
});

exportPreset.addEventListener("change", () => {
  templateField.hidden = exportPreset.value !== "label";
});

downloadButton.addEventListener("click", async () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) {
    return;
  }

  setBusy(true, "Creating Excel...");
  try {
    const blob = createExcelXmlBlob(validRows, exportPreset.value, labelTemplate.value);
    downloadBlob(blob, `${sanitizeFileName(fileName.value || "niimbot-name-list")}.xls`);
    setStatus("Excel downloaded");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

downloadCsvButton.addEventListener("click", () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) return;

  const csv = createCsv(validRows, exportPreset.value, labelTemplate.value);
  const dataUrl = `data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(csv)}`;
  const opened = window.open(dataUrl, "_blank");
  if (!opened) {
    window.location.href = dataUrl;
  }
  setStatus("CSV opened — save or share it");
});

copyCsvButton.addEventListener("click", async () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) return;

  const { headers, values } = getExportData(validRows, exportPreset.value, labelTemplate.value);
  const tabText = [headers, ...values]
    .map((row) => row.join("\t"))
    .join("\n");

  try {
    await navigator.clipboard.writeText(tabText);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = tabText;
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  setStatus("Copied — paste into Google Sheets or Excel");
});

function parseList(text) {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const parsed = [];
  for (const line of lines) {
    if (looksLikeHeading(line)) continue;
    const row = parseLine(line);
    if (row.name) parsed.push(row);
  }
  return parsed;
}

function cleanLine(line) {
  return line
    .trim()
    .replace(/^[\s>*•●▪◦\-–—]+/, "")
    .replace(/^\(?\d{1,4}\)?[\s.)\-:]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeHeading(line) {
  const normalized = line.toLowerCase().replace(/[^a-z]/g, "");
  return ["name", "names", "namelist", "senarainama", "nama", "no", "bil"].includes(normalized);
}

function parseLine(line) {
  let remaining = line;
  const meterMatch = remaining.match(/\b\d+(?:[.,]\d+)?\s*(?:m|meter|metre)\b/i);
  const meter = meterMatch
    ? meterMatch[0].replace(",", ".").replace(/\s*(?:m|meter|metre)$/i, "").trim()
    : "";
  if (meterMatch) remaining = remaining.replace(meterMatch[0], " ");

  const parts = remaining
    .split(/\s*(?:\||\t|,|;|\/|\s+-\s+)\s*/)
    .map((part) => part.trim().replace(/^[-–—]+|[-–—]+$/g, "").trim())
    .filter(Boolean);

  let name = parts.shift() || remaining.trim();
  return {
    name: titleCaseName(name.replace(/\s{2,}/g, " ").trim()),
    meter,
  };
}

function titleCaseName(value) {
  if (!value) return "";
  if (value === value.toUpperCase() && value.length > 3) {
    return value
      .toLowerCase()
      .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
  }
  return value;
}

function renderRows() {
  if (!rows.length) {
    rowsBody.innerHTML = `<tr class="empty-row"><td colspan="4">Paste a list or upload a PDF to begin.</td></tr>`;
    rowCount.textContent = "0 rows";
    return;
  }

  rowsBody.innerHTML = "";
  rows.forEach((row, index) => {
    const tr = document.createElement("tr");
    tr.dataset.index = index;
    tr.innerHTML = `
      <td class="row-number">${index + 1}</td>
      <td><input data-field="name" value="${escapeHtml(row.name)}" aria-label="Name ${index + 1}"></td>
      <td><input data-field="meter" value="${escapeHtml(row.meter || "")}" aria-label="Meter ${index + 1}"></td>
      <td><button class="delete-button" type="button" title="Delete row" aria-label="Delete row ${index + 1}">×</button></td>
    `;
    tr.querySelector(".delete-button").addEventListener("click", () => {
      syncRowsFromTable();
      rows.splice(index, 1);
      renderRows();
    });
    rowsBody.append(tr);
  });

  rowCount.textContent = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
  downloadButton.title = "Download Excel";
}

function syncRowsFromTable() {
  rows = [...rowsBody.querySelectorAll("tr[data-index]")].map((tr) => ({
    name: tr.querySelector('[data-field="name"]').value.trim(),
    meter: tr.querySelector('[data-field="meter"]').value.trim(),
  }));
}

function setBusy(isBusy, message) {
  parseButton.disabled = isBusy;
  extractPdfButton.disabled = isBusy || !pdfInput.files?.[0];
  downloadButton.disabled = isBusy;
  downloadCsvButton.disabled = isBusy;
  copyCsvButton.disabled = isBusy;
  if (message) setStatus(message);
}

function setStatus(message, isError = false) {
  statusPill.textContent = message;
  statusPill.style.background = isError ? "#fff0ed" : "var(--green-soft)";
  statusPill.style.color = isError ? "var(--danger)" : "var(--green)";
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sanitizeFileName(value) {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function extractPdfText(file) {
  const pdfjsLib = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(groupPdfItems(content.items).join("\n"));
  }

  const text = pages.join("\n").trim();
  if (!text) {
    throw new Error("No text found. This may be a scanned PDF and needs OCR.");
  }
  return text;
}

function groupPdfItems(items) {
  const lines = new Map();
  items.forEach((item) => {
    const text = String(item.str || "").trim();
    if (!text) return;
    const y = Math.round((item.transform?.[5] || 0) / 3) * 3;
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y).push({ x: item.transform?.[4] || 0, text });
  });

  return [...lines.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, line]) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

function getExportData(dataRows, preset, template) {
  let headers;
  let values;
  if (preset === "label") {
    headers = ["Label Text"];
    values = dataRows.map((row) => [applyTemplate(template || "{name} - {meter} meter", row)]);
  } else if (preset === "full") {
    headers = ["Name", "Meter"];
    values = dataRows.map((row) => [row.name, row.meter]);
  } else {
    headers = ["Name"];
    values = dataRows.map((row) => [row.name]);
  }
  return { headers, values };
}

function createExcelXmlBlob(dataRows, preset, template) {
  const { headers, values } = getExportData(dataRows, preset, template);
  const rowsXml = [headers, ...values]
    .map((row, rowIndex) => {
      const cells = row
        .map((value) => {
          const isNumber = typeof value === "number";
          return `<Cell${rowIndex === 0 ? ' ss:StyleID="Header"' : ""}><Data ss:Type="${isNumber ? "Number" : "String"}">${escapeXml(value)}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cells}</Row>`;
    })
    .join("");

  const columns = headers
    .map((header) => `<Column ss:AutoFitWidth="0" ss:Width="${header === "Label Text" ? 300 : header === "Name" ? 200 : 130}"/>`)
    .join("");

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/></Style>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#176B48" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="NIIMBOT Import">
  <Table>${columns}${rowsXml}</Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane></WorksheetOptions>
 </Worksheet>
</Workbook>`;

  return new Blob(["\uFEFF", xml], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
}

function createCsv(dataRows, preset, template) {
  const { headers, values } = getExportData(dataRows, preset, template);
  return [headers, ...values]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function prepareDownloadRows() {
  if (!rows.length && sourceText.value.trim()) {
    rows = parseList(sourceText.value);
    renderRows();
  }
  syncRowsFromTable();
  const validRows = rows.filter((row) => row.name.trim());
  if (!validRows.length) {
    setStatus("Paste at least one name first", true);
    sourceText.focus();
  }
  return validRows;
}

function downloadBlob(blob, downloadName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function applyTemplate(template, row) {
  return template
    .replaceAll("{name}", row.name || "")
    .replaceAll("{meter}", row.meter || "")
    .replace(/\s+-\s*(?=-|$)/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+-\s*$/g, "")
    .trim();
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
