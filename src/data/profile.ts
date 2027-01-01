export interface MetricItem {
  value: string;
  label: string;
  detail: string;
  href: string;
}

export interface ExperienceBlock {
  system: string;
  metric: string;
  summary: string;
  tags: string[];
}

export interface SkillGroup {
  index: string;
  category: string;
  items: string[];
}

export const PROFILE = {
  name: 'Jugnu Gill',
  handle: 'Franken14',
  role: 'Software Engineer 2',
  company: 'HCL Software',
  location: 'Noida, India',
  headline: 'Building resilient distributed systems and stateful AI infrastructure.',
  bio: 'Backend and systems engineer specializing in high-throughput Go & Python services, fault-tolerant workflow orchestration, and production-grade agentic systems backed by Redis and PostgreSQL.',
  email: 'jugnu31gill@outlook.com',
  links: {
    github: 'https://github.com/Franken14',
    linkedin: 'https://www.linkedin.com/in/jugnu-gill/',
    leetcode: 'https://leetcode.com/franken10',
    resume: '/resume/Jugnu_Gill_Resume.pdf',
  },
  telemetryMetrics: [
    {
      value: '48,402 RPS',
      label: 'Distributed Rate Limiter',
      detail: '8.9ms p99 · Go + Redis Cluster + Lua',
      href: '/projects/rate-limiter',
    },
    {
      value: '80,000+ LOC',
      label: 'Legacy Core Refactored',
      detail: 'Parser & execution services at HCL Software',
      href: '/#experience',
    },
    {
      value: '~0% Failure',
      label: 'Airflow Orchestration',
      detail: '100% execution integrity across external outages',
      href: '/#experience',
    },
    {
      value: 'Top 80',
      label: 'PGEE 2022 · IIIT Hyderabad',
      detail: 'M.Tech CS · GATE CS 2022 AIR 1949',
      href: '/#education',
    },
  ] satisfies MetricItem[],
  experience: {
    role: 'Software Engineer 2',
    company: 'HCL Software',
    period: 'July 2024 – Present',
    location: 'Noida, UP',
    summary:
      'Architecting core event-management, recommendation, routing, and orchestration services for enterprise AIOps workloads.',
    blocks: [
      {
        system: 'IntelliOps Event Management (IEM)',
        metric: 'Core Engine',
        summary:
          'Architected the core recommendation and parser services for the IEM platform, designing an engine that dynamically recommends runbooks based on ticketing data, user-defined functions (UDFs), synonyms, and discriminators.',
        tags: ['Python', 'Parser Engine', 'UDFs', 'AIOps'],
      },
      {
        system: 'Large-Scale System Refactoring',
        metric: '80,000+ LOC',
        summary:
          'Led the refactoring of 80,000+ lines of legacy code across core parser and execution services, significantly improving maintainability, testability, and system extensibility.',
        tags: ['Architecture', 'Refactoring', 'Extensibility'],
      },
      {
        system: 'Intelligent Traffic Routing',
        metric: 'Threshold-Driven',
        summary:
          'Built dynamic routing logic that evaluates recommendation outputs via regex and name-based parsing, routing tickets cleanly to manual or automated resolution modes based on strict module-level thresholds.',
        tags: ['Routing', 'Regex Parsing', 'Automation'],
      },
      {
        system: 'Demo Control Center (DCC) Migration',
        metric: '~0% Internal Failure',
        summary:
          'Migrated the DCC orchestrator to Apache Airflow, engineering a resilient orchestration layer that preserves 100% execution integrity despite intermittent downtime from external services.',
        tags: ['Apache Airflow', 'Fault Tolerance', 'Orchestration'],
      },
    ] satisfies ExperienceBlock[],
  },
  skills: [
    {
      index: '01',
      category: 'Languages',
      items: ['Python', 'Go', 'JavaScript (ES6+)', 'Node.js', 'SQL', 'Lua'],
    },
    {
      index: '02',
      category: 'Backend & Web Frameworks',
      items: ['FastAPI', 'Django REST Framework', 'React.js', 'Vue.js', 'WebSockets', 'OpenAPI (Swagger)'],
    },
    {
      index: '03',
      category: 'Databases & Distributed State',
      items: ['PostgreSQL', 'pgvector', 'Redis Cluster', 'AWS RDS', 'Data Warehouse Query Patterns'],
    },
    {
      index: '04',
      category: 'AI Agents & Orchestration',
      items: ['LangGraph', 'LangChain', 'Hybrid RAG (RRF)', 'Apache Airflow', 'Celery'],
    },
    {
      index: '05',
      category: 'Infrastructure & Observability',
      items: ['Docker', 'Prometheus', 'Boto3', 'Apache Superset', 'Chart.js'],
    },
  ] satisfies SkillGroup[],
  education: [
    {
      institution: 'IIIT Hyderabad',
      degree: 'Master of Technology in Computer Science',
      period: 'Aug 2022 – June 2024',
      location: 'Hyderabad, Telangana',
      highlight: 'Focus on distributed systems, software engineering, and computer science fundamentals.',
    },
    {
      institution: 'Chandigarh University',
      degree: 'Bachelor of Engineering in Computer Science',
      period: 'Aug 2017 – May 2021',
      location: 'Mohali, Punjab',
      highlight: 'Core undergraduate curriculum in algorithms, operating systems, databases, and networks.',
    },
  ],
  achievements: [
    {
      badge: 'AIR 1949',
      title: 'GATE CS 2022',
      detail: 'All-India Rank 1949 in Graduate Aptitude Test in Engineering (Computer Science).',
    },
    {
      badge: 'Top 80 Nationwide',
      title: 'IIIT-H PGEE 2022',
      detail: 'Ranked among the top 80 candidates nationwide in the Postgraduate Entrance Examination.',
    },
  ],
};
