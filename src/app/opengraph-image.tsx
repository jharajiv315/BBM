import { ImageResponse } from "next/og";

export const alt = "BBM Attendance — Berry Blast Media";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          background: "#520f30",
          color: "#ffffff",
          padding: "70px 80px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 360,
            height: 330,
            background: "#ffffff",
            borderRadius: 36,
            marginRight: 60,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://bbm-smoky-kappa.vercel.app/logo.png"
            alt=""
            width={300}
            height={252}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 64, fontWeight: 800 }}>BBM Attendance</div>
          <div style={{ fontSize: 36, fontWeight: 700, color: "#d594b4", marginTop: 12 }}>
            Berry Blast Media
          </div>
          <div style={{ fontSize: 32, color: "#f6eff2", marginTop: 28, lineHeight: 1.35 }}>
            Check-ins, leaves &amp; approvals for the whole team.
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 42,
              background: "#5fae45",
              borderRadius: 999,
              padding: "14px 30px",
              fontSize: 28,
              fontWeight: 700,
              alignSelf: "flex-start",
            }}
          >
            Made by Voyager
          </div>
        </div>
      </div>
    ),
    size
  );
}
