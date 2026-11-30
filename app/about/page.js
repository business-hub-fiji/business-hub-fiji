
const services = [
  {
    icon: "🏢",
    title: "Business Directory",
    description: "Find local businesses across Fiji by category and by town, or let your phone pick your nearest town."
  },
  {
    icon: "🛍️",
    title: "Online Mall",
    description: "Browse and compare products and services, then message, call or map the business directly."
  },
  {
    icon: "🌐",
    title: "Shop Websites",
    description: "Every registered business gets its own shop website with photos, products and opening hours."
  },
  {
    icon: "📅",
    title: "Bookings & Enquiries",
    description: "Customers send booking requests by verified email, and the business owner confirms each one."
  },
  {
    icon: "📈",
    title: "Business Desk",
    description: "Record stock, sales documents and payments from your shop dashboard."
  },
  {
    icon: "🔎",
    title: "Local Service Requests",
    description: "Tell us what you need and where, and we point you to providers in that town."
  }
];

export default function Home() {
  return (
    <main style={{
      color: "#17243a",
      minHeight: "100vh",
      background: "transparent"
    }}>
      <header style={{
        background: "#10213c",
        color: "white",
        padding: "22px 6%",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "15px"
      }}>
        <div>
          <div style={{
            fontSize: "23px",
            fontWeight: "bold"
          }}>
            BUSINESS HUB FIJI
          </div>
          <small>One Platform. Every Business.</small>
        </div>
        <nav style={{
          display: "flex",
          gap: "18px",
          flexWrap: "wrap"
        }}>
          <a href="#services" style={linkStyle}>Explore</a>
          <a href="#about" style={linkStyle}>About</a>
          <a href="/register.html" style={linkStyle}>Join Us</a>
        </nav>
      </header>

      <section style={{
        background: "linear-gradient(130deg,#10213c,#174d70)",
        color: "white",
        padding: "85px 7%",
        textAlign: "center"
      }}>
        <p style={{color:"#e8c879",fontWeight:"bold"}}>
          WELCOME TO FIJI'S DIGITAL BUSINESS NETWORK
        </p>
        <h1 style={{
          fontSize: "clamp(36px,7vw, sixty)",
          fontSize: "clamp(36px,7vw,60px)",
          maxWidth: "850px",
          margin: "20px auto",
          lineHeight: 1.15
        }}>
          Connecting People. Empowering Businesses.
        </h1>
        <p style={{
          maxWidth: "650px",
          margin: "20px auto",
          lineHeight: 1.8,
          color: "#dce8f5"
        }}>
          Discover local businesses, compare products and services,
          send bookings and run your shop, all in one place.
        </p>
        <div style={{
          display: "flex",
          justifyContent: "center",
          gap: "12px",
          flexWrap: "wrap",
          marginTop: "30px"
        }}>
          <a href="#services" style={primaryButton}>
            Explore Platform
          </a>
          <a href="/register.html" style={secondaryButton}>
            Join Business Hub
          </a>
        </div>
      </section>

      <section id="services" style={{
        padding: "65px 6%"
      }}>
        <h2 style={{textAlign:"center",fontSize:"32px"}}>
          Everything Your Business Needs
        </h2>
        <p style={{
          textAlign:"center",
          color:"#64748b",
          marginBottom:"35px"
        }}>
          One connected ecosystem for Fiji.
        </p>

        <div style={{
          display:"grid",
          gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",
          gap:"20px"
        }}>
          {services.map((service) => (
            <article key={service.title} style={{
              background:"white",
              padding:"27px",
              borderRadius:"14px",
              border:"1px solid #e5eaf1"
            }}>
              <div style={{fontSize:"34px"}}>
                {service.icon}
              </div>
              <h3>{service.title}</h3>
              <p style={{
                color:"#64748b",
                lineHeight:1.7
              }}>
                {service.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="about" style={{
        background:"white",
        padding:"55px 8%",
        textAlign:"center"
      }}>
        <h2>Building Fiji's Digital Economy</h2>
        <p style={{
          maxWidth:"700px",
          margin:"15px auto",
          lineHeight:1.8,
          color:"#64748b"
        }}>
          Business Hub Fiji connects customers with local businesses
          in every town, and gives each business the tools to be
          found, booked and paid.
        </p>
      </section>

      <section id="join" style={{
        padding:"65px 7%",
        background:"#eaf0f7",
        textAlign:"center"
      }}>
        <h2>Become Part of the Network</h2>
        <p>Start building your digital business presence.</p>
        <p style={{color:"#64748b"}}>
          Listing in the mall is free, and your shop website is free for
          the first 2 months. To keep it online after that, or to be
          featured, choose a plan from $15 a month. See <a href="/plans">Plans</a>.
        </p>
        <div style={{
          display:"flex",
          gap:"14px",
          justifyContent:"center",
          flexWrap:"wrap",
          marginTop:"24px"
        }}>
          <a href="/register.html#business" style={joinPrimary}>
            Register my business
          </a>
          <a href="/register.html#customer" style={joinSecondary}>
            Join as a customer
          </a>
        </div>
      </section>

      <footer style={{
        background:"#10213c",
        color:"white",
        padding:"30px",
        textAlign:"center"
      }}>
        <strong>BUSINESS HUB FIJI</strong>
        <p>Connecting People. Empowering Businesses.</p>
        <small>© 2026 Business Hub Fiji. All rights reserved.</small>
      </footer>
    </main>
  );
}

const linkStyle = {
  color:"white",
  textDecoration:"none"
};

const primaryButton = {
  background:"#e8c879",
  color:"#10213c",
  padding:"14px 23px",
  borderRadius:"7px",
  textDecoration:"none",
  fontWeight:"bold"
};

const secondaryButton = {
  border:"1px solid white",
  color:"white",
  padding:"14px 23px",
  borderRadius:"7px",
  textDecoration:"none"
};

const joinPrimary = {
  background:"#10213c",
  color:"white",
  padding:"14px 23px",
  borderRadius:"7px",
  textDecoration:"none",
  fontWeight:"bold"
};

const joinSecondary = {
  border:"1px solid #10213c",
  color:"#10213c",
  padding:"14px 23px",
  borderRadius:"7px",
  textDecoration:"none",
  fontWeight:"bold"
};

