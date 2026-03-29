function detectDelimiter(headerLine) {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semicolonCount = (headerLine.match(/;/g) || []).length;

  if (tabCount > commaCount && tabCount >= semicolonCount) {
    return "\t";
  }

  if (semicolonCount > commaCount) {
    return ";";
  }

  return ",";
}

function parseRows(text, delimiter) {
  const rows = [];
  let cell = "";
  let row = [];
  let insideQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"') {
      if (insideQuotes && nextCharacter === '"') {
        cell += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
      continue;
    }

    if (!insideQuotes && character === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }

    if (!insideQuotes && (character === "\n" || character === "\r")) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }

      row.push(cell);
      cell = "";

      if (row.some((value) => value.trim() !== "")) {
        rows.push(row);
      }

      row = [];
      continue;
    }

    cell += character;
  }

  row.push(cell);
  if (row.some((value) => value.trim() !== "")) {
    rows.push(row);
  }

  return rows;
}

export function parseDelimitedText(text) {
  const normalized = String(text || "").replace(/^\uFEFF/, "");
  const [headerLine = ""] = normalized.split(/\r?\n/, 1);
  const delimiter = detectDelimiter(headerLine);
  const rows = parseRows(normalized, delimiter);

  if (!rows.length) {
    return {
      delimiter,
      headers: [],
      rows: []
    };
  }

  const headers = rows[0].map((header) => header.trim());
  const body = rows.slice(1).map((cells) => {
    const row = {};
    headers.forEach((header, index) => {
      row[header] = (cells[index] || "").trim();
    });
    return row;
  });

  return {
    delimiter,
    headers,
    rows: body
  };
}
