### HMS

Hotel Management System (HMS) is a comprehensive Frappe-based application designed to manage hotel operations seamlessly within the ERPNext ecosystem. This app provides tools to efficiently manage room bookings, guest check-ins/check-outs, billing, housekeeping, and more—all from a unified web-based dashboard.

### Installation

You can install this app using the [bench](https://github.com/frappe/bench) CLI:

```bash
cd $PATH_TO_YOUR_BENCH
bench get-app $URL_OF_THIS_REPO --branch develop
bench install-app hms
```

### Contributing

This app uses `pre-commit` for code formatting and linting. Please [install pre-commit](https://pre-commit.com/#installation) and enable it for this repository:

```bash
cd apps/hms
pre-commit install
```

Pre-commit is configured to use the following tools for checking and formatting your code:

- ruff
- eslint
- prettier
- pyupgrade

### License

mit
# hms
