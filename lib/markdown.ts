export const CODE_LANGUAGES = [
  { value: "c", label: "C" },
  { value: "cpp", label: "C++" },
  { value: "java", label: "Java" },
  { value: "python", label: "Python" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "sql", label: "SQL" },
  { value: "bash", label: "Bash" },
  { value: "json", label: "JSON" },
  { value: "plaintext", label: "Plain text" }
] as const;

export const DEFAULT_CODE_LANGUAGE = "c";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normalizeCodeLanguage(value: string) {
  return CODE_LANGUAGES.some(language => language.value === value)
    ? value
    : "plaintext";
}

function highlightCodeHtml(source: string, language: string) {
  const lang = normalizeCodeLanguage(language);
  if (lang === "plaintext" || !source) return escapeHtml(source) || "<br>";

  const keywordGroups: Record<string, string> = {
    c: "auto break case char const continue default do double else enum extern float for goto if int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while",
    cpp: "alignas auto bool break case char class const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long namespace new nullptr operator private protected public register return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while",
    java: "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null",
    python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield",
    javascript: "async await break case catch class const continue debugger default delete do else export extends false finally for from function if import in instanceof let new null return super switch this throw true try typeof var void while yield",
    typescript: "abstract any as async await boolean break case catch class const constructor continue debugger declare default delete do else enum export extends false finally for from function if implements import in instanceof interface keyof let namespace never new null number private protected public readonly return super switch this throw true try type typeof undefined var void while yield",
    sql: "add all alter and as asc begin between by case cast check column commit constraint create cross current_date current_time database default delete desc distinct drop else end exists false fetch foreign from full group having in index inner insert into is join key left like limit not null offset on or order outer primary procedure references right rollback row select set table then true union unique update use values view when where with",
    bash: "case do done elif else esac fi for function if in select then time until while"
  };
  const keywords = (keywordGroups[lang] ?? "").split(/\s+/).filter(Boolean).join("|");
  const keywordPattern = keywords ? "\\b(?:" + keywords + ")\\b" : "(?!)";
  const hashPattern = lang === "python" || lang === "bash"
    ? "#[^\\n]*"
    : "#[ \\t]*(?:include|define|if|ifdef|ifndef|endif|pragma)\\b";
  const pattern = new RegExp(
    "(" + hashPattern + "|//[^\\n]*|--[^\\n]*|/\\*[\\s\\S]*?\\*/|<[^>\\n]+>|\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*'|" + keywordPattern + "|\\b\\d+(?:\\.\\d+)?\\b|\\b[A-Za-z_]\\w*(?=\\s*\\())",
    "g"
  );

  return source.replace(pattern, token => {
    let tokenClass = "function";
    if (/^#/.test(token)) tokenClass = lang === "python" || lang === "bash" ? "comment" : "directive";
    else if (/^(\/\/|--|\/\*)/.test(token)) tokenClass = "comment";
    else if (/^<[^>]+>$/.test(token)) tokenClass = "include";
    else if (/^["']/.test(token)) tokenClass = "string";
    else if (/^\d/.test(token)) tokenClass = "number";
    else if (keywords && new RegExp("^(?:" + keywords + ")$").test(token)) tokenClass = "keyword";
    return '<span class="code-token-' + tokenClass + '">' + escapeHtml(token) + "</span>";
  });
}

export function createMarkdownCodeBlockHtml(code: string, language: string, inserted = false) {
  const safeLanguage = normalizeCodeLanguage(language);
  const options = CODE_LANGUAGES.map(({ value, label }) =>
    '<option value="' + value + '"' + (value === safeLanguage ? " selected" : "") + ">" + label + "</option>"
  ).join("");
  const codeHtml = code ? highlightCodeHtml(code, safeLanguage) : "<br>";
  return (
    '<div class="markdown-code-block" data-language="' + safeLanguage + '"' +
      (inserted ? ' data-inserted="true"' : "") + ">" +
      '<div class="markdown-code-header" contenteditable="false">' +
        '<span class="markdown-code-label">CODE</span>' +
        '<select class="markdown-code-language" aria-label="코드 언어">' + options + "</select>" +
      "</div>" +
      "<pre><code>" + codeHtml + "</code></pre>" +
    "</div>"
  );
}

function serializeCodeText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1) return "";

  const element = node as HTMLElement;
  if (element.tagName === "BR") return "\n";

  let result = "";
  for (const child of Array.from(element.childNodes)) {
    const childText = serializeCodeText(child);
    const isBlockLine = child.nodeType === 1 && ["DIV", "P"].includes((child as HTMLElement).tagName);
    if (isBlockLine && result && !result.endsWith("\n")) result += "\n";
    result += childText;
    if (isBlockLine && !result.endsWith("\n")) result += "\n";
  }
  return result;
}

export function highlightCodeBlocks(editor: HTMLElement) {
  editor.querySelectorAll<HTMLElement>(".markdown-code-block").forEach(block => {
    const code = block.querySelector("pre code");
    if (!code) return;
    const language = normalizeCodeLanguage(block.dataset.language ?? "plaintext");
    const source = serializeCodeText(code).replace(/\n+$/, "");
    code.innerHTML = highlightCodeHtml(source, language);
  });
}

export function normalizeMarkdownColor(value: string) {
  const color = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  const rgb = color.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/);
  if (!rgb) return "";
  const channels = rgb.slice(1, 4).map(Number);
  if (channels.some(channel => channel < 0 || channel > 255)) return "";
  return "#" + channels.map(channel => channel.toString(16).padStart(2, "0")).join("");
}


export function safeMarkdownHref(value: string) {
  const href = value.trim();
  if (/^(https?:\/\/|mailto:)/i.test(href) || href.startsWith("/") || href.startsWith("#")) {
    return href;
  }
  return "";
}

function renderInlineMarkdown(value: string, imageUrls: Record<string, string> = {}) {
  const tokens: string[] = [];
  const stash = (html: string) => {
    tokens.push(html);
    return "\u0000" + (tokens.length - 1) + "\u0000";
  };

  // Protect inline code first: literal <u> inside backticks must remain code.
  let source = value.replace(/\x60([^\x60]+)\x60/g, (_match, code: string) =>
    stash("<code>" + escapeHtml(code) + "</code>")
  );
  // Underline uses limited HTML syntax because standard Markdown has no underline marker.
  source = source.replace(/<(u|ins)>([\s\S]*?)<\/\1>/gi, (_match, _tag: string, content: string) =>
    stash("<u>" + renderInlineMarkdown(content, imageUrls) + "</u>")
  );
  source = source.replace(
    /<span\s+style=["']color:\s*(#[0-9a-f]{6})["']\s*>([\s\S]*?)<\/span>/gi,
    (_match, color: string, content: string) =>
      stash('<span style="color: ' + color.toLowerCase() + '">' + renderInlineMarkdown(content, imageUrls) + "</span>")
  );
  source = source.replace(/!\[([^\]]*)\]\(checkpoint-image:([^)]+)\)/g, (_match, alt: string, encodedReference: string) => {
    try {
      const [encodedPath, rawOptions = ""] = encodedReference.split("?");
      const path = decodeURIComponent(encodedPath);
      const options = new URLSearchParams(rawOptions);
      const clampNumber = (value: string | null, fallback: number, min: number, max: number) => {
        if (value === null || value.trim() === "") return fallback;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
      };
      const width = clampNumber(options.get("w"), 80, 20, 100);
      const ratioValue = options.get("r") ?? "original";
      const ratio = ["original", "1:1", "4:3", "16:9", "3:4"].includes(ratioValue) ? ratioValue : "original";
      const zoom = clampNumber(options.get("z"), 100, 100, 300);
      const cropX = clampNumber(options.get("x"), 50, 0, 100);
      const cropY = clampNumber(options.get("y"), 50, 0, 100);
      const hasCrop = options.has("cw") && options.has("ch");
      const cropLeft = clampNumber(options.get("cx"), 0, 0, 99);
      const cropTop = clampNumber(options.get("cy"), 0, 0, 99);
      const cropWidth = Math.min(100 - cropLeft, clampNumber(options.get("cw"), 100, 1, 100));
      const cropHeight = Math.min(100 - cropTop, clampNumber(options.get("ch"), 100, 1, 100));
      const cropAspect = clampNumber(options.get("ar"), 4 / 3, 0.1, 10);
      const src = imageUrls[path];
      const srcAttribute = src ? ' src="' + escapeHtml(src) + '"' : "";
      const wrapperStyle = [
        "display:block",
        "position:relative",
        "box-sizing:border-box",
        "width:" + width + "%",
        "max-width:100%",
        "margin:26px auto",
        "overflow:visible",
        hasCrop
          ? "aspect-ratio:" + (cropAspect * cropWidth / cropHeight)
          : ratio === "original" ? "" : "aspect-ratio:" + ratio.replace(":", " / ")
      ].filter(Boolean).join(";");
      const imageStyle = hasCrop
        ? "display:block;position:absolute;left:" + (-cropLeft / cropWidth * 100) + "%;top:" + (-cropTop / cropHeight * 100) + "%;width:" + (100 / cropWidth) + "%;height:" + (100 / cropHeight) + "%;max-width:none;object-fit:fill;transform:none;"
        : ratio === "original"
          ? "display:block;position:relative;width:100%;height:auto;max-width:100%;object-fit:contain;transform:scale(" + zoom / 100 + ");transform-origin:" + cropX + "% " + cropY + "%;"
          : "display:block;position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:cover;object-position:" + cropX + "% " + cropY + "%;transform:scale(" + zoom / 100 + ");transform-origin:" + cropX + "% " + cropY + "%;";
      const cropAttributes = hasCrop
        ? ' data-checkpoint-image-crop-x="' + cropLeft + '" data-checkpoint-image-crop-y="' + cropTop +
          '" data-checkpoint-image-crop-width="' + cropWidth + '" data-checkpoint-image-crop-height="' + cropHeight +
          '" data-checkpoint-image-aspect-ratio="' + cropAspect + '"'
        : "";
      const visualStyle = hasCrop
        ? "position:absolute;inset:0;width:100%;height:100%;overflow:hidden;"
        : "";
      return stash(
        '<span class="markdown-note-image-frame" data-checkpoint-image-path="' + escapeHtml(path) +
        '" data-checkpoint-image-width="' + width + '" data-checkpoint-image-ratio="' + ratio +
        '" data-checkpoint-image-zoom="' + zoom + '" data-checkpoint-image-x="' + cropX +
        '" data-checkpoint-image-y="' + cropY + '"' + cropAttributes +
        ' contenteditable="false" draggable="false" style="' + escapeHtml(wrapperStyle) + '">' +
        '<span class="markdown-note-image-content" style="' + escapeHtml(visualStyle) + '">' +
        '<img class="markdown-note-image" crossorigin="anonymous" data-checkpoint-image-path="' + escapeHtml(path) +
        '"' + srcAttribute + ' alt="' + escapeHtml(alt || "이미지") +
        '" draggable="false" style="' + escapeHtml(imageStyle) + '">' + '</span>' +
        '</span>'
      );
    } catch {
      return alt || "이미지";
    }
  });
  let html = escapeHtml(source);
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, (_match, text: string) =>
    stash("<strong><em>" + text + "</em></strong>")
  );
  html = html.replace(/___(.+?)___/g, (_match, text: string) =>
    stash("<strong><em>" + text + "</em></strong>")
  );
  html = html.replace(/\*\*(.+?)\*\*/g, (_match, text: string) =>
    stash("<strong>" + text + "</strong>")
  );
  html = html.replace(/__(.+?)__/g, (_match, text: string) =>
    stash("<strong>" + text + "</strong>")
  );
  html = html.replace(/~~(.+?)~~/g, (_match, text: string) =>
    stash("<del>" + text + "</del>")
  );
  html = html.replace(/\*([^*\n]+)\*/g, (_match, text: string) =>
    stash("<em>" + text + "</em>")
  );
  html = html.replace(/_([^_\n]+)_/g, (_match, text: string) =>
    stash("<em>" + text + "</em>")
  );
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, rawHref: string) => {
    const href = safeMarkdownHref(rawHref.replace(/&amp;/g, "&"));
    return href
      ? stash('<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + label + "</a>")
      : label;
  });
  html = html.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<]+)/gi, (_match, prefix: string, rawUrl: string) => {
    const trailing = rawUrl.match(/[.,!?;:)\]}]+$/)?.[0] ?? "";
    const url = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl;
    const decodedUrl = url.replace(/&amp;/g, "&");
    const href = safeMarkdownHref(decodedUrl.startsWith("www.") ? "https://" + decodedUrl : decodedUrl);
    return href
      ? prefix + stash('<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + url + "</a>") + trailing
      : prefix + rawUrl;
  });

  let rendered = html;
  for (let pass = 0; pass <= tokens.length; pass += 1) {
    const next = rendered.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => tokens[Number(index)] ?? "");
    if (next === rendered) break;
    rendered = next;
  }
  return rendered;
}

export function markdownToHtml(markdown: string, imageUrls: Record<string, string> = {}) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let index = 0;

  const isBlockStart = (line: string) =>
    /^\s*\x60{3}/.test(line) ||
    /^\s*~~~/.test(line) ||
    /^\s*:::align-(?:left|center|right)\s*$/.test(line) ||
    /^#{1,3}\s+/.test(line) ||
    /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line) ||
    /^\s*>/.test(line) ||
    /^\s*(?:[-+*]|\d+[.)])\s+/.test(line);

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const alignmentBlock = line.match(/^\s*:::align-(left|center|right)\s*$/);
    if (alignmentBlock) {
      const alignment = alignmentBlock[1];
      const contentLines: string[] = [];
      let depth = 1;
      index += 1;

      while (index < lines.length && depth > 0) {
        const currentLine = lines[index];
        if (/^\s*:::align-(?:left|center|right)\s*$/.test(currentLine)) {
          depth += 1;
          contentLines.push(currentLine);
        } else if (currentLine.trim() === ":::") {
          depth -= 1;
          if (depth > 0) contentLines.push(currentLine);
        } else {
          contentLines.push(currentLine);
        }
        index += 1;
      }

      const content = markdownToHtml(contentLines.join("\n"), imageUrls);
      blocks.push('<div data-checkpoint-align="' + alignment + '" style="text-align:' + alignment + '">' + content + "</div>");
      continue;
    }

    const codeFence = line.match(/^\s*(\x60{3}|~~~)\s*(.*)$/);
    if (codeFence) {
      const fence = codeFence[1];
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence)) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const language = normalizeCodeLanguage((codeFence[2].trim().split(/\s+/)[0] ?? "plaintext").toLowerCase());
      blocks.push(createMarkdownCodeBlockHtml(codeLines.join("\n"), language));
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      blocks.push("<h" + level + ">" + renderInlineMarkdown(heading[2], imageUrls) + "</h" + level + ">");
      index += 1;
      continue;
    }

    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push("<hr>");
      index += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      blocks.push("<blockquote><p>" + renderInlineMarkdown(quoteLines.join("\n"), imageUrls).replace(/\n/g, "<br>") + "</p></blockquote>");
      continue;
    }

    const listMatch = line.match(/^\s*(?:(\d+)[.)]|[-+*])\s+(.*)$/);
    if (listMatch) {
      const ordered = Boolean(listMatch[1]);
      const items: string[] = [];
      while (index < lines.length) {
        const item = lines[index].match(/^\s*(?:(\d+)[.)]|[-+*])\s+(.*)$/);
        if (!item || Boolean(item[1]) !== ordered) break;
        const itemAlignment = item[2].match(/^\{align=(left|center|right)\}\s?(.*)$/);
        const itemText = itemAlignment ? itemAlignment[2] : item[2];
        const alignmentStyle = itemAlignment ? ' style="text-align:' + itemAlignment[1] + '"' : "";
        items.push("<li" + alignmentStyle + ">" + renderInlineMarkdown(itemText, imageUrls) + "</li>");
        index += 1;
      }
      const tag = ordered ? "ol" : "ul";
      blocks.push("<" + tag + ">" + items.join("") + "</" + tag + ">");
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && (paragraph.length === 0 || !isBlockStart(lines[index]))) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push("<p>" + renderInlineMarkdown(paragraph.join("\n"), imageUrls).replace(/\n/g, "<br>") + "</p>");
  }

  return blocks.join("");
}

export function htmlToMarkdown(html: string) {
  const parsed = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
  const root = parsed.body.firstElementChild;
  if (!root) return "";

  const inline = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";

    const element = node as HTMLElement;
    const tag = element.tagName;

    // Image editing controls are UI only; never serialize them as note content.
    if (element.classList.contains("markdown-note-image-control")) return "";

    const children = Array.from(element.childNodes).map(inline).join("");

    if (tag === "BR") return "\n";
    if (tag === "HR") return "\n---\n";
    if (tag === "SPAN" && element.classList.contains("markdown-note-image-frame")) {
      const path = element.dataset.checkpointImagePath ?? "";
      if (!path) return "";
      const image = element.querySelector<HTMLImageElement>("img.markdown-note-image");
      const alt = (image?.getAttribute("alt") ?? "이미지").replace(/[\[\]()\r\n]/g, " ").trim() || "이미지";
      const width = Math.min(100, Math.max(20, Number(element.dataset.checkpointImageWidth) || 80));
      const ratioValue = element.dataset.checkpointImageRatio ?? "original";
      const ratio = ["original", "1:1", "4:3", "16:9", "3:4"].includes(ratioValue) ? ratioValue : "original";
      const zoom = Math.min(300, Math.max(100, Number(element.dataset.checkpointImageZoom) || 100));
      const cropXValue = Number(element.dataset.checkpointImageX);
      const cropYValue = Number(element.dataset.checkpointImageY);
      const cropX = Number.isFinite(cropXValue) ? Math.min(100, Math.max(0, cropXValue)) : 50;
      const cropY = Number.isFinite(cropYValue) ? Math.min(100, Math.max(0, cropYValue)) : 50;
      const cropWidthValue = Number(element.dataset.checkpointImageCropWidth);
      const cropHeightValue = Number(element.dataset.checkpointImageCropHeight);
      const hasCrop = Number.isFinite(cropWidthValue) && Number.isFinite(cropHeightValue) &&
        element.dataset.checkpointImageCropWidth !== undefined && element.dataset.checkpointImageCropHeight !== undefined;
      const cropLeftValue = Number(element.dataset.checkpointImageCropX);
      const cropTopValue = Number(element.dataset.checkpointImageCropY);
      const cropLeft = hasCrop && Number.isFinite(cropLeftValue) ? Math.max(0, Math.min(99, cropLeftValue)) : 0;
      const cropTop = hasCrop && Number.isFinite(cropTopValue) ? Math.max(0, Math.min(99, cropTopValue)) : 0;
      const cropWidth = hasCrop ? Math.max(1, Math.min(100 - cropLeft, cropWidthValue)) : 100;
      const cropHeight = hasCrop ? Math.max(1, Math.min(100 - cropTop, cropHeightValue)) : 100;
      const cropAspectValue = Number(element.dataset.checkpointImageAspectRatio);
      const cropAspect = Number.isFinite(cropAspectValue) && cropAspectValue > 0 ? Math.min(10, Math.max(.1, cropAspectValue)) : 4 / 3;
      const options = new URLSearchParams();
      if (width !== 100) options.set("w", String(width));
      if (ratio !== "original") options.set("r", ratio);
      if (zoom !== 100) options.set("z", String(zoom));
      if (cropX !== 50) options.set("x", String(cropX));
      if (cropY !== 50) options.set("y", String(cropY));
      if (hasCrop) {
        options.set("cx", String(cropLeft));
        options.set("cy", String(cropTop));
        options.set("cw", String(cropWidth));
        options.set("ch", String(cropHeight));
        options.set("ar", String(cropAspect));
      }
      const query = options.toString();
      return "![" + alt + "](checkpoint-image:" + encodeURIComponent(path) + (query ? "?" + query : "") + ")";
    }
    if (tag === "IMG") {
      const path = element.getAttribute("data-checkpoint-image-path") ?? "";
      if (!path) return "";
      const alt = (element.getAttribute("alt") ?? "이미지").replace(/[\[\]()\r\n]/g, " ").trim() || "이미지";
      return "![" + alt + "](checkpoint-image:" + encodeURIComponent(path) + ")";
    }
    if (tag === "B" || tag === "STRONG") return "**" + children + "**";
    if (tag === "I" || tag === "EM") return "*" + children + "*";
    if (tag === "U" || tag === "INS") return "<u>" + children + "</u>";
    if (tag === "S" || tag === "STRIKE" || tag === "DEL") return "~~" + children + "~~";
    if (tag === "CODE" && !element.closest(".markdown-code-block")) return String.fromCharCode(96) + children + String.fromCharCode(96);
    if (tag === "FONT" || tag === "SPAN") {
      const rawColor = tag === "FONT" ? (element.getAttribute("color") ?? element.style.color) : element.style.color;
      const color = normalizeMarkdownColor(rawColor);
      const underlined = /\bunderline\b/i.test(element.style.textDecorationLine + " " + element.style.textDecoration)
        ? "<u>" + children + "</u>" : children;
      return color ? '<span style="color: ' + color + '">' + underlined + "</span>" : underlined;
    }
    if (tag === "A") {
      const href = safeMarkdownHref(element.getAttribute("href") ?? "");
      return href ? "[" + children + "](" + href + ")" : children;
    }
    return children;
  };

  const serializeList = (element: HTMLElement, depth = 0): string => {
    const ordered = element.tagName === "OL";
    let number = 0;
    const rows = Array.from(element.children)
      .filter(child => child.tagName === "LI")
      .map(child => {
        number += 1;
        const item = child as HTMLElement;
        const text = Array.from(item.childNodes)
          .filter(node => !(node.nodeType === 1 && ["UL", "OL"].includes((node as HTMLElement).tagName)))
          .map(inline)
          .join("")
          .trim();
        const nested = Array.from(item.children)
          .filter(nestedList => nestedList.tagName === "UL" || nestedList.tagName === "OL")
          .map(nestedList => serializeList(nestedList as HTMLElement, depth + 1))
          .join("")
          .trimEnd();
        const prefix = ordered ? (number + ". ") : "- ";
        const itemAlignment = item.style.textAlign;
        const alignmentPrefix = !element.style.textAlign && ["left", "center", "right"].includes(itemAlignment)
          ? "{align=" + itemAlignment + "} "
          : "";
        return "  ".repeat(depth) + prefix + alignmentPrefix + text + (nested ? "\n" + nested : "");
      });
    return rows.join("\n") + "\n\n";
  };

  const block = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";

    const element = node as HTMLElement;
    const tag = element.tagName;
    const children = Array.from(element.childNodes);

    if (tag === "DIV" && element.classList.contains("markdown-code-block")) {
      const language = normalizeCodeLanguage(element.dataset.language ?? "plaintext");
      const codeElement = element.querySelector("pre code") ?? element.querySelector("pre");
      const code = codeElement ? serializeCodeText(codeElement).replace(/\n+$/, "") : "";
      const fenceLanguage = language === "plaintext" ? "" : language;
      const fence = String.fromCharCode(96).repeat(3);
      return fence + fenceLanguage + "\n" + code + "\n" + fence + "\n\n";
    }

    let content = "";
    if (tag === "H1" || tag === "H2" || tag === "H3") {
      const level = Number(tag.slice(1));
      content = "#".repeat(level) + " " + children.map(inline).join("") + "\n\n";
    } else if (tag === "P") {
      content = children.map(inline).join("") + "\n\n";
    } else if (tag === "UL" || tag === "OL") {
      content = serializeList(element);
    } else if (tag === "BLOCKQUOTE") {
      const quoteContent = children.map(block).join("").trimEnd();
      content = quoteContent.split("\n").map(line => line ? "> " + line : ">").join("\n") + "\n\n";
    } else if (tag === "PRE") {
      const fence = String.fromCharCode(96).repeat(3);
      content = fence + "\n" + serializeCodeText(element).replace(/\n+$/, "") + "\n" + fence + "\n\n";
    } else if (tag === "HR") {
      content = "---\n\n";
    } else if (tag === "DIV") {
      const hasBlockChild = children.some(child =>
        child.nodeType === 1 &&
        ["DIV", "P", "UL", "OL", "BLOCKQUOTE", "PRE", "H1", "H2", "H3", "HR"].includes((child as HTMLElement).tagName)
      );
      content = hasBlockChild ? children.map(block).join("") : children.map(inline).join("");
      content += content.endsWith("\n") ? "" : "\n";
    } else {
      content = inline(element);
    }

    const rawAlignment = element.dataset.checkpointAlign || element.style.textAlign;
    const alignment = rawAlignment === "left" || rawAlignment === "center" || rawAlignment === "right"
      ? rawAlignment
      : "";
    if (!alignment || !content.trim()) return content;

    return ":::align-" + alignment + "\n" + content.trimEnd() + "\n:::\n\n";
  };

  return Array.from(root.childNodes)
    .map(block)
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
