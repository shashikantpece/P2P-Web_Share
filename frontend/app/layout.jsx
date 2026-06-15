export const metadata = {
  title: "P2P File Share",
  description: "Decentralized browser-native file sharing via WebRTC",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, padding: 0, background: "#0d0d0d" }}>
        {children}
      </body>
    </html>
  );
}
