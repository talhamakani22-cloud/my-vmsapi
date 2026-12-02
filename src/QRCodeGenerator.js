import { useEffect, useState } from 'react';
import './Report.css';

function QRCodeGenerator({ onBackToDashboard }) {
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Construct the complaint URL based on current environment
    const protocol = window.location.protocol;
    const hostname = window.location.hostname;
    const port = window.location.port;
    const portStr = port ? `:${port}` : '';
    const complaintUrl = `${protocol}//${hostname}${portStr}/?screen=complaintForm`;
    setQrUrl(complaintUrl);
    setLoading(false);
  }, []);

  const downloadQR = () => {
    // Create QR code using an external API
    const apiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qrUrl)}`;
    const link = document.createElement('a');
    link.href = apiUrl;
    link.download = 'complaint-registration-qr.png';
    link.click();
  };

  const copyURL = () => {
    navigator.clipboard.writeText(qrUrl).then(() => {
      alert('URL copied to clipboard!');
    });
  };

  if (loading) {
    return <div>Loading...</div>;
  }

  return (
    <div className="report-container">
      <div className="report-header">
        <div className="report-title">
          {onBackToDashboard && (
            <button className="back-btn" onClick={onBackToDashboard}>
              ←
            </button>
          )}
          <div>
            <h1>📱 Complaint Registration QR Code</h1>
            <p className="subtitle">Scan this QR code to register a complaint without opening the app</p>
          </div>
        </div>
      </div>

      <div className="report-content qr-page-content">
        <div className="qr-page-layout">
          <section className="qr-instructions" aria-labelledby="qr-instructions-title">
            <span className="qr-section-label">GETTING STARTED</span>
            <h2 id="qr-instructions-title">How to use</h2>
            <p>Make it easy for visitors to register and track their complaints.</p>
            <ol>
              <li>Download or take a screenshot of the QR code</li>
              <li>Display it at reception, waiting areas, or via email</li>
              <li>Users scan the code with their phone camera</li>
              <li>They are taken directly to the complaint form</li>
              <li>After submission, they receive a complaint ticket number</li>
              <li>They can track their complaint using the ticket number</li>
            </ol>
          </section>

          <section className="qr-scan-panel" aria-labelledby="qr-scan-title">
            <span className="qr-section-label">COMPLAINT REGISTRATION</span>
            <h2 id="qr-scan-title">Scan to get started</h2>
            <p>Share this QR code with users so they can register complaints directly.</p>
            <div className="qr-image-frame">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(qrUrl)}`}
                alt="Complaint registration QR code"
              />
            </div>
            <div className="qr-url">{qrUrl}</div>
            <div className="qr-actions">
              <button type="button" className="search-btn" onClick={downloadQR}>
                📥 Download QR Code
              </button>
              <button type="button" className="search-btn" onClick={copyURL}>
                📋 Copy URL
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default QRCodeGenerator;
