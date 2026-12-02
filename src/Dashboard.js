import { useEffect, useState } from 'react';
import AssessmentRounded from '@mui/icons-material/AssessmentRounded';
import DashboardRounded from '@mui/icons-material/DashboardRounded';
import FemaleRounded from '@mui/icons-material/FemaleRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import MenuRounded from '@mui/icons-material/MenuRounded';
import MaleRounded from '@mui/icons-material/MaleRounded';
import QrCode2Rounded from '@mui/icons-material/QrCode2Rounded';
import RepeatRounded from '@mui/icons-material/RepeatRounded';
import SupportAgentRounded from '@mui/icons-material/SupportAgentRounded';
import VerifiedUserRounded from '@mui/icons-material/VerifiedUserRounded';
import './Dashboard.css';
import { apiUrl } from './apiClient';

function Dashboard({
  onNavigateToReport,
  onNavigateToComplaintTrack,
  onNavigateToQRCode,
  onLogout,
}) {
  const [visitors, setVisitors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navigationGroups = [
    {
      label: 'TOOLS',
      items: [
        { label: 'Reports', icon: AssessmentRounded, onClick: onNavigateToReport },
        { label: 'Complaint tracking', icon: SupportAgentRounded, onClick: onNavigateToComplaintTrack },
        { label: 'QR code', icon: QrCode2Rounded, onClick: onNavigateToQRCode },
      ],
    },
  ];

  useEffect(() => {
    let isMounted = true;

    const fetchVisitors = async (showLoader = false) => {
      if (showLoader && isMounted) {
        setLoading(true);
      }
      setError('');
      try {
        const res = await fetch(apiUrl('/api/visitors'), {
          credentials: 'include',
        });
        const data = await res.json();
        if (data.success) {
          if (isMounted) {
            setVisitors(data.visitors);
          }
        } else {
          if (isMounted) {
            setError(data.message || 'Failed to fetch visitors');
          }
        }
      } catch (err) {
        if (isMounted) {
          setError('Failed to fetch visitors');
        }
      }
      if (showLoader && isMounted) {
        setLoading(false);
      }
    };

    fetchVisitors(true);

    const refreshInterval = setInterval(() => {
      fetchVisitors(false);
    }, 60000);

    return () => {
      isMounted = false;
      clearInterval(refreshInterval);
    };
  }, []);

  // Compute stats
  const totalRecords = visitors.length;
  const maleCount = visitors.filter(v => v.gender === 'Male').length;
  const femaleCount = visitors.filter(v => v.gender === 'Female').length;
  const visitsByEmiratesId = visitors.reduce((counts, visitor) => {
    const emiratesId = String(visitor.emiratesId || '').replace(/\D/g, '');
    if (emiratesId) {
      counts[emiratesId] = (counts[emiratesId] || 0) + 1;
    }
    return counts;
  }, {});
  const uniqueVisitorCount = Object.keys(visitsByEmiratesId).length;
  const repeatVisitorCount = Object.values(visitsByEmiratesId).filter((count) => count > 1).length;
  // Expiring soon: expiryDate within next 30 days
  const expiringSoon = visitors.filter(v => {
    if (!v.expiryDate) return false;
    const expiry = new Date(v.expiryDate);
    const now = new Date();
    const diff = (expiry - now) / (1000 * 60 * 60 * 24);
    return diff >= 0 && diff <= 30;
  }).length;

  // Visitor types
  const uaeCitizens = visitors.filter(v => v.nationality === 'UAE').length;
  const residents = visitors.filter(v => v.nationality !== 'UAE').length;
  const visitorTypes = [
    { type: 'UAE Citizens', count: uaeCitizens, color: '#6c63ff' },
    { type: 'Residents', count: residents, color: '#a78bfa' },
    { type: 'Unique visitors', count: uniqueVisitorCount, color: '#38bdf8' },
    { type: 'Expiring Soon', count: expiringSoon, color: '#34d399' },
  ];
  const totalVisitorTypes = visitorTypes.reduce((sum, v) => sum + v.count, 0);

  // Recent visitors (last 5 by created time)
  const recentVisitors = [...visitors]
    .sort((a, b) => {
      const aDate = new Date(a.createdAt || a.checkInTime || a.issueDate || 0);
      const bDate = new Date(b.createdAt || b.checkInTime || b.issueDate || 0);
      return bDate - aDate;
    })
    .slice(0, 5);
  const getVisitorId = (visitor) => visitor.visitorId || visitor._id || 'Pending';

  // Month-wise data from real records (last 6 months)
  const monthlyData = (() => {
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setHours(0, 0, 0, 0);
      date.setMonth(date.getMonth() - (5 - index));
      return {
        month: date.toLocaleDateString('en-US', { month: 'short' }),
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        visitors: 0,
      };
    });

    const monthIndexByKey = months.reduce((acc, item, index) => {
      acc[item.key] = index;
      return acc;
    }, {});

    const monthlyIds = months.map(() => new Set());
    const monthlyReturningIds = months.map(() => new Set());
    const seenIds = new Set();
    const datedVisitors = visitors
      .map((visitor) => ({
        visitor,
        eventDate: new Date(visitor.createdAt || visitor.checkInTime || visitor.issueDate || 0),
      }))
      .filter(({ eventDate }) => !Number.isNaN(eventDate.getTime()))
      .sort((a, b) => a.eventDate - b.eventDate);

    datedVisitors.forEach(({ visitor, eventDate }) => {
      const eventKey = `${eventDate.getFullYear()}-${String(eventDate.getMonth() + 1).padStart(2, '0')}`;
      const index = monthIndexByKey[eventKey];
      const emiratesId = String(visitor.emiratesId || '').replace(/\D/g, '');
      if (index !== undefined) {
        months[index].visitors += 1;
        if (emiratesId) {
          monthlyIds[index].add(emiratesId);
          if (seenIds.has(emiratesId)) {
            monthlyReturningIds[index].add(emiratesId);
          }
        }
      }
      if (emiratesId) seenIds.add(emiratesId);
    });

    return months.map(({ month, visitors }, index) => ({
      month,
      visitors,
      unique: monthlyIds[index].size,
      returning: monthlyReturningIds[index].size,
    }));
  })();
  const maxVisitors = Math.max(...monthlyData.map(d => d.visitors), 1);
  const sixMonthTotal = monthlyData.reduce((sum, item) => sum + item.visitors, 0);
  const monthlyChartPoints = monthlyData.map((item, index) => ({
    ...item,
    x: 34 + (532 / (monthlyData.length - 1)) * index,
    y: 166 - (item.visitors / maxVisitors) * 130,
  }));
  const monthlyLinePath = monthlyChartPoints
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
  const monthlyAreaPath = `${monthlyLinePath} L 566 178 L 34 178 Z`;
  const additionalChartSeries = [
    { key: 'unique', label: 'Unique IDs', className: 'unique' },
    { key: 'returning', label: 'Returning IDs', className: 'returning' },
  ].map((series) => {
    const points = monthlyChartPoints.map((point) => ({
      x: point.x,
      y: 166 - (point[series.key] / maxVisitors) * 130,
      month: point.month,
    }));
    return {
      ...series,
      points,
      path: points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' '),
    };
  });

  return (
    <div className="dashboard-container">
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Close navigation menu"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`dashboard-sidebar${sidebarOpen ? ' is-open' : ''}`}>
        <div className="sidebar-brand">
          <img src={require('./assets/images/secure-pass.jpeg')} alt="" />
          <div>
            <strong>Secure Pass</strong>
            <span>VISITOR MANAGEMENT</span>
          </div>
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          <span className="sidebar-section-label">OVERVIEW</span>
          <button type="button" className="sidebar-link active" aria-current="page">
            <DashboardRounded />
            <span>Dashboard</span>
          </button>

          {navigationGroups.map((group) => (
            <div className="sidebar-group" key={group.label}>
              <span className="sidebar-section-label">{group.label}</span>
              {group.items.map(({ label, icon: Icon, onClick }) => (
                <button
                  type="button"
                  className="sidebar-link"
                  key={label}
                  onClick={() => {
                    setSidebarOpen(false);
                    onClick();
                  }}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-account">
            <span className="sidebar-avatar">A</span>
            <div>
              <strong>Workspace admin</strong>
              <span>Administrator</span>
            </div>
          </div>
          <button type="button" className="sidebar-logout" onClick={onLogout}>
            <LogoutRounded />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <div className="dashboard-header">
          <div className="dashboard-heading-row">
            <button
              type="button"
              className="sidebar-menu-toggle"
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <MenuRounded />
            </button>
            <div className="dashboard-title">
              <span className="dashboard-eyebrow">OVERVIEW</span>
              <h1>Emirates ID Dashboard</h1>
              <p className="subtitle">Monitor and manage Emirates ID records</p>
            </div>
          </div>
          <div className="dashboard-live-status">
            <span />
            Live data
          </div>
        </div>

      {/* Stats Cards */}
      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-icon stat-icon-purple"><GroupsRounded /></div>
          <div className="stat-info">
            <span className="stat-label">Total Records</span>
            <span className="stat-number">{totalRecords}</span>
            <span className="stat-caption">Visitor profiles</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-icon-blue"><MaleRounded /></div>
          <div className="stat-info">
            <span className="stat-label">Male</span>
            <span className="stat-number">{maleCount}</span>
            <span className="stat-caption">Registered visitors</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-icon-pink"><FemaleRounded /></div>
          <div className="stat-info">
            <span className="stat-label">Female</span>
            <span className="stat-number">{femaleCount}</span>
            <span className="stat-caption">Registered visitors</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-icon-green"><VerifiedUserRounded /></div>
          <div className="stat-info">
            <span className="stat-label">Unique visitors</span>
            <span className="stat-number highlight">{uniqueVisitorCount}</span>
            <span className="stat-caption">Distinct Emirates IDs</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-icon-amber"><RepeatRounded /></div>
          <div className="stat-info">
            <span className="stat-label">Repeat visitors</span>
            <span className="stat-number highlight">{repeatVisitorCount}</span>
            <span className="stat-caption">Visitors with multiple visits</span>
          </div>
        </div>
      </div>

      <div className="dashboard-content">
        {/* Charts Row */}
        <div className="charts-row">
          {/* Monthly Registrations Chart */}
          <div className="chart-card">
            <div className="line-chart-heading">
              <div>
                <h3 className="chart-title">Monthly registrations</h3>
                <p>Monthly records, distinct IDs and returning IDs</p>
              </div>
              <div className="line-chart-total">
                <strong>{sixMonthTotal}</strong>
                <span>total</span>
              </div>
            </div>
            <div className="line-chart-legend" aria-label="Chart series">
              <span><i className="line-chart-legend-swatch records" /> Records</span>
              <span><i className="line-chart-legend-swatch unique" /> Unique IDs</span>
              <span><i className="line-chart-legend-swatch returning" /> Returning IDs</span>
            </div>
            <div className="line-chart">
              <svg
                viewBox="0 0 600 200"
                role="img"
                aria-label={`Monthly registrations for the last six months: ${monthlyData
                  .map((item) => `${item.month}: ${item.visitors} records, ${item.unique} unique IDs, ${item.returning} returning IDs`)
                  .join('; ')}. Returning IDs have an earlier recorded visit.`}
              >
                <defs>
                  <linearGradient id="registration-area" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#ff5364" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#ff5364" stopOpacity="0.015" />
                  </linearGradient>
                </defs>
                {[36, 76, 116, 156].map((y) => (
                  <line
                    key={y}
                    x1="24"
                    x2="576"
                    y1={y}
                    y2={y}
                    className="line-chart-grid"
                  />
                ))}
                <path d={monthlyAreaPath} className="line-chart-area" />
                <path d={monthlyLinePath} className="line-chart-path" />
                {monthlyChartPoints.map((point) => (
                  <g key={point.month}>
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r="9"
                      className="line-chart-point-halo"
                    />
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r="4.5"
                      className="line-chart-point"
                    />
                    <text
                      x={point.x}
                      y={Math.max(point.y - 13, 16)}
                      className="line-chart-value"
                    >
                      {point.visitors}
                    </text>
                  </g>
                ))}
                {additionalChartSeries.map((series) => (
                  <g key={series.key} className={`line-chart-series ${series.className}`}>
                    <path d={series.path} className="line-chart-series-path" />
                    {series.points.map((point) => (
                      <circle key={point.month} cx={point.x} cy={point.y} r="4" />
                    ))}
                  </g>
                ))}
              </svg>
              <div className="line-chart-values">
                <table aria-label="Monthly registration chart values">
                  <thead>
                    <tr>
                      <th scope="col">Series</th>
                      {monthlyData.map((item) => (
                        <th scope="col" key={item.month}>{item.month}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { key: 'visitors', label: 'Records', className: 'records' },
                      ...additionalChartSeries,
                    ].map((series) => (
                      <tr key={series.key} className={series.className}>
                        <th scope="row">{series.label}</th>
                        {monthlyData.map((item) => (
                          <td key={item.month}>{item[series.key]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* ID Types Chart */}
          <div className="chart-card id-statistics-card">
            <h3 className="chart-title">ID Statistics</h3>
            <div className="donut-chart-container">
              <div className="donut-chart">
                <svg viewBox="0 0 100 100">
                  {visitorTypes.reduce((acc, item, index) => {
                    const percentage = totalVisitorTypes
                      ? (item.count / totalVisitorTypes) * 100
                      : 0;
                    const previousPercentages = visitorTypes
                      .slice(0, index)
                      .reduce(
                        (sum, v) => sum + (totalVisitorTypes ? (v.count / totalVisitorTypes) * 100 : 0),
                        0
                      );
                    const strokeDasharray = `${percentage} ${100 - percentage}`;
                    const strokeDashoffset = -previousPercentages;
                    
                    acc.push(
                      <circle
                        key={index}
                        cx="50"
                        cy="50"
                        r="40"
                        fill="none"
                        stroke={item.color}
                        strokeWidth="12"
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        transform="rotate(-90 50 50)"
                        style={{ transition: 'all 0.3s ease' }}
                      />
                    );
                    return acc;
                  }, [])}
                </svg>
                <div className="donut-center">
                  <span className="donut-total">{totalVisitorTypes}</span>
                  <span className="donut-label">Total</span>
                </div>
              </div>
              <div className="legend">
                {visitorTypes.map((item, index) => (
                  <div className="legend-item" key={index}>
                    <span className="legend-color" style={{ background: item.color }}></span>
                    <span className="legend-text">{item.type}</span>
                    <span className="legend-count">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Records Table */}
        <div className="recent-visitors-card">
          <h3 className="chart-title">Recent Emirates ID Records</h3>
          <div className="visitors-table">
            <div className="table-header">
              <span>Visitor ID</span>
              <span>Emirates ID</span>
              <span>Full Name (English)</span>
              <span>Gender</span>
              <span>Expiry Date</span>
            </div>
            {recentVisitors.map((visitor, index) => (
              <div className="table-row" key={index}>
                <span className="visitor-id">{getVisitorId(visitor)}</span>
                <span className="visitor-identity">
                  <span className="visitor-name emirates-id">{visitor.emiratesId}</span>
                  {(visitsByEmiratesId[String(visitor.emiratesId || '').replace(/\D/g, '')] || 0) > 1 && (
                    <span className="repeat-visit-badge">
                      Repeat · {visitsByEmiratesId[String(visitor.emiratesId || '').replace(/\D/g, '')]} visits
                    </span>
                  )}
                </span>
                <span className="visitor-type">{visitor.fullNameEnglish || visitor.nameEn}</span>
                <span className={`visitor-status ${visitor.gender?.toLowerCase()}`}>
                  {visitor.gender}
                </span>
                <span className="visitor-time">{visitor.expiryDate}</span>
              </div>
            ))}
            {!recentVisitors.length && !loading && (
              <div className="table-empty-state">
                <span className="table-empty-icon"><GroupsRounded /></span>
                <strong>No visitor records yet</strong>
                <span>New Emirates ID records will appear here.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="dashboard-actions">
        <button className="action-btn primary" onClick={onNavigateToReport}>
          View Reports
        </button>
        <button className="action-btn primary" onClick={onNavigateToComplaintTrack}>
          Track Complaint
        </button>
        <button className="action-btn primary" onClick={onNavigateToQRCode}>
          QR Code
        </button>
        {loading && <div style={{marginTop: 10}}>Loading...</div>}
        {error && <div style={{color: 'red', marginTop: 10}}>{error}</div>}
      </div>
      {/* Complaint QR modal removed */}
      </main>
    </div>
  );
}

export default Dashboard;
