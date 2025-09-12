# Bank Management System v2.0

A comprehensive console-based bank management application built in C++ for managing client accounts, banking operations, and user administration with advanced permission control.

## 🆕 What's New in Version 2.0

Version 2.0 introduces significant enhancements including:
- **Multi-User System**: Complete user management with authentication
- **Permission-Based Access**: Granular access control for different user roles
- **Enhanced Security**: User authentication with username/password protection

## 📋 Complete Feature Set

### Version 1.0 Features (Base System)
- ✅ **Client Management**: Complete CRUD operations for bank clients
- ✅ **Account Operations**: Create, view, update, and delete client accounts
- ✅ **Data Persistence**: File-based storage system using text files
- ✅ **Interactive Menu**: User-friendly console interface with menu navigation
- ✅ **Input Validation**: Robust error handling and input validation
- ✅ **Account Security**: PIN code protection for client accounts
- ✅ **Banking Transactions**: Deposit, withdrawal, and balance management
- ✅ **Advanced Menu System**: Separate menus for transactions and user management

### Version 2.0 New Features
- 🆕 **User Authentication System**: Secure login with username/password
- 🆕 **User Management**: Add, delete, update, and find system users
- 🆕 **Permission Control**: 7 different permission levels for access control
- 🆕 **Admin Protection**: Built-in admin user with special protections
- 🆕 **Session Management**: User session tracking and logout functionality

## 🔐 Default Login Credentials

**Default Admin Access:**
- Username: `admin`
- Password: `123`

*Note: The admin user has full system access and cannot be deleted or modified by other users.*

## 🏛️ System Architecture

### Three-Tier Menu System

1. **Main Menu** (8 options)
   - Show Client List
   - Add New Client
   - Delete Client
   - Update Client Info
   - Find Client
   - Transactions
   - Manage Users
   - Logout

2. **Transactions Menu** (4 options)
   - Deposit
   - Withdraw
   - Total Balances
   - Return to Main Menu

3. **User Management Menu** (6 options)
   - List Users
   - Add New User
   - Delete User
   - Update User
   - Find User
   - Return to Main Menu

### Permission System

The system uses bitwise operations for granular permission control:

| Permission | Bit Value | Access Level |
|------------|-----------|--------------|
| List Clients | 1 | View client information |
| Add New Clients | 2 | Create new client accounts |
| Delete Clients | 4 | Remove client accounts |
| Update Clients | 8 | Modify client information |
| Find Clients | 16 | Search client database |
| Transactions | 32 | Perform banking operations |
| Manage Users | 64 | User administration |
| Full Access | -1 | All permissions |

## 🔧 Core Functionality

### Client Management
- **Account Creation**: Register new clients with unique account numbers
- **Information Management**: Store and manage client personal data
- **Account Validation**: Prevent duplicate account numbers
- **Data Integrity**: Comprehensive input validation

### Banking Operations
- **Deposits**: Add funds to client accounts with confirmation
- **Withdrawals**: Remove funds with balance verification
- **Balance Inquiry**: View individual and total system balances
- **Transaction Security**: Confirmation prompts for all operations

### User Administration
- **User Registration**: Create new system users with custom permissions
- **Access Control**: Assign specific permissions to users
- **User Maintenance**: Update user credentials and permissions
- **Security Features**: Admin user protection and validation

### File Storage System
- **Clients.txt**: Client account information
- **Users.txt**: System user credentials and permissions
- **Custom Delimiter**: Uses `#//#` separator for data fields
- **Atomic Operations**: Safe file read/write operations

### Security Features
- **Authentication**: Username/password verification
- **Permission Validation**: Function-level access control
- **Admin Protection**: Prevents admin account modification
- **Session Management**: User state tracking

## 📁 File Format

### Client Data Format
```
AccountNumber#//#PinCode#//#Name#//#Phone#//#Balance
```

### User Data Format
```
Username#//#Password#//#PermissionFlags
```

## 🚀 Getting Started

1. **Compile**: Use any C++ compiler (g++, Visual Studio, etc.)
2. **Run**: Execute the compiled binary
3. **Login**: Use admin/123 or create new users
4. **Navigate**: Use numbered menu options
5. **Manage**: Perform banking and user operations

## 🔒 Security Notes

- Change default admin password after first login
- Assign minimal required permissions to users
- Regular backup of data files recommended
- Admin user cannot be deleted or modified by non-admin users

## 💡 Usage Tips

- Always verify account numbers before transactions
- Use confirmation prompts for destructive operations
- Regularly review user permissions
- Monitor total system balances

## 🛠️ System Requirements

- C++ Compiler (C++11 or later)
- Console/Terminal environment
- File system read/write permissions
- Minimum 1MB disk space for data files

---

**Version History:**
- v1.0: Basic client management system and banking transactions

- v2.0: Added user management, permissions. 

## License 📄

This project is open-source and free to use for educational or non-commercial purposes.

 ## Author 👨‍💻

**Mohamed Seddiki**
- 🐙 GitHub: [@Mohamed6seddiki](https://github.com/Mohamed6seddiki)
