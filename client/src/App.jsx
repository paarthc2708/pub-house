import ChatWidget from "./components/ChatWidget";

export default function App() {
  return (
    <div className="app">
      <main className="app-content">
        <div className="brand">
          <span className="brand-logo">P</span>
          <div>
            <h1>Pub House</h1>
            <p>Udaipur, Rajasthan</p>
          </div>
        </div>
      </main>
      <ChatWidget />
    </div>
  );
}
