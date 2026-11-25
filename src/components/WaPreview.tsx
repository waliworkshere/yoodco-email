import type { Template } from "@/lib/whatsapp/shared";

export type PreviewData = {
  headerType?: string; headerText?: string; headerImageUrl?: string | null;
  body: string; footer?: string; buttons?: { type: string; text: string }[]; businessName?: string;
};

function render(text: string, vars?: string[]) {
  let t = text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => (vars?.[Number(n) - 1] ? vars[Number(n) - 1] : `{{${n}}}`));
  t = t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return t.replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/_([^_\n]+)_/g, "<i>$1</i>").replace(/~([^~\n]+)~/g, "<s>$1</s>");
}

export function WaPreview({ data, vars }: { data: PreviewData; vars?: string[] }) {
  const name = data.businessName || "Your business";
  return (
    <div className="wa-phone" aria-label="WhatsApp preview">
      <div className="bar"><span className="av">{name[0]}</span>{name}</div>
      <div className="screen">
        <div className="wa-bubble">
          <div className="in">
            {data.headerType === "TEXT" && data.headerText ? <div className="hd" dangerouslySetInnerHTML={{ __html: render(data.headerText, vars) }} /> : null}
            {data.headerType && ["IMAGE", "VIDEO", "DOCUMENT"].includes(data.headerType) ? (
              <div className="img">{data.headerImageUrl && data.headerImageUrl.startsWith("blob:") ? <img src={data.headerImageUrl} alt="" /> : data.headerType.toLowerCase()}</div>
            ) : null}
            <div dangerouslySetInnerHTML={{ __html: render(data.body || "Your message appears here…", vars) }} />
            {data.footer ? <div className="ft">{data.footer}</div> : null}
            <div className="tm">9:41</div>
          </div>
          {(data.buttons || []).filter((b) => b.text).map((b, i) => (
            <div key={i} className="bt">{b.type === "URL" ? "↗ " : b.type === "PHONE_NUMBER" ? "✆ " : "↩ "}{b.text}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function templateToPreview(t: Pick<Template, "components">, businessName?: string): PreviewData {
  const c = (type: string) => t.components?.find((x) => x.type === type);
  const h = c("HEADER");
  return { headerType: h?.format || "NONE", headerText: h?.text, body: c("BODY")?.text || "", footer: c("FOOTER")?.text, buttons: c("BUTTONS")?.buttons || [], businessName };
}
