#include <iostream>
#include <fstream>
#include <string>
#include <vector>
#include <iomanip>

using namespace std;
const string ClientsFileName = "Clients.txt";
const string UserFileName = "Users.txt";

enum enMainMenueOptions
{
    eListClients = 1,
    eAddNewClient = 2,
    eDeleteClient = 3,
    eUpdateClient = 4,
    eFindClient = 5,
    eShowTransactionsMenue = 6,
    eManageUsers = 7,
    eLogout = 8
};
enum enTransactionsMenueOptions
{
    eDeposit = 1,
    eWithdraw = 2,
    eShowTotalBalance = 3,
    eShowMainMenue = 4
};
enum enManageUsersOptions
{
    eListUser = 1,
    eAddNewUser = 2,
    eDeleteUser = 3,
    eUpdateUser = 4,
    eFindUser = 5,
    eMainMenue = 6
};
enum enPermission
{
    PListClients = 1,
    PAddNewClients = 2,
    PDeleteClients = 4,
    PUpdateClients = 8,
    PFindClients = 16,
    PTransactions = 32,
    PManageUsers = 64
};

void ShowMainMenue();
void ShowTransactionsMenue();
void ShowManageUsersScreen();
void Login();

struct sClient
{
    string AccountNumber;
    string PinCode;
    string Name;
    string Phone;
    double AccountBalance;
    bool MarkForDelete = false;
};

struct sUser
{
    string Username;
    string Password;
    string permission;
    bool MarkForDelete = false;
};

sUser User;

bool FindUserByUsername(string FileName, vector<sUser> vUsers, string Username, sUser &user)
{
    for (sUser C : vUsers)
    {

        if (C.Username == Username)
        {
            user = C;
            return true;
        }
    }
    return false;
}

vector<string> SplitString(string S1, string Delim)
{

    vector<string> vString;

    short pos = 0;
    string sWord;

    while ((pos = S1.find(Delim)) != std::string::npos)
    {
        sWord = S1.substr(0, pos);
        if (sWord != "")
        {
            vString.push_back(sWord);
        }

        S1.erase(0, pos + Delim.length());
    }

    if (S1 != "")
    {
        vString.push_back(S1);
    }

    return vString;
}

sClient ConvertLinetoRecord(string Line, string Seperator = "#//#")
{

    sClient Client;
    vector<string> vClientData;

    vClientData = SplitString(Line, Seperator);

    Client.AccountNumber = vClientData[0];
    Client.PinCode = vClientData[1];
    Client.Name = vClientData[2];
    Client.Phone = vClientData[3];
    Client.AccountBalance = stod(vClientData[4]);

    return Client;
}

string ConvertRecordToLine(sClient Client, string Seperator = "#//#")
{

    string stClientRecord = "";

    stClientRecord += Client.AccountNumber + Seperator;
    stClientRecord += Client.PinCode + Seperator;
    stClientRecord += Client.Name + Seperator;
    stClientRecord += Client.Phone + Seperator;
    stClientRecord += to_string(Client.AccountBalance);

    return stClientRecord;
}

sUser ConvertLinetoRecordUser(string Line, string Seperator = "#//#")
{

    sUser User;
    vector<string> vUserData;

    vUserData = SplitString(Line, Seperator);

    User.Username=vUserData[0];
    User.Password=vUserData[1];
    User.permission=vUserData[2];

    return User;
}

string ConvertRecordUserToLine(sUser User, string Seperator = "#//#")
{

    string stUserRecord = "";

    stUserRecord += User.Username + Seperator;
    stUserRecord +=  User.Password+ Seperator;
    stUserRecord += User.permission ;

    return stUserRecord;
}

bool ClientExistsByAccountNumber(string AccountNumber, string FileName)
{

    vector<sClient> vClients;

    fstream MyFile;
    MyFile.open(FileName, ios::in);

    if (MyFile.is_open())
    {

        string Line;
        sClient Client;

        while (getline(MyFile, Line))
        {

            Client = ConvertLinetoRecord(Line);
            if (Client.AccountNumber == AccountNumber)
            {
                MyFile.close();
                return true;
            }

            vClients.push_back(Client);
        }

        MyFile.close();
    }

    return false;
}

sClient ReadNewClient()
{
    sClient Client;

    cout << "Enter Account Number? ";

    getline(cin >> ws, Client.AccountNumber);

    while (ClientExistsByAccountNumber(Client.AccountNumber, ClientsFileName))
    {
        cout << "\nClient with [" << Client.AccountNumber << "] already exists, Enter another Account Number? ";
        getline(cin >> ws, Client.AccountNumber);
    }

    cout << "Enter PinCode? ";
    getline(cin, Client.PinCode);

    cout << "Enter Name? ";
    getline(cin, Client.Name);

    cout << "Enter Phone? ";
    getline(cin, Client.Phone);

    cout << "Enter AccountBalance? ";
    cin >> Client.AccountBalance;

    return Client;
}

bool UserExistsByUsername(string Username, string FileName)
{

    vector<sUser> vUser;

    fstream MyFile;
    MyFile.open(FileName, ios::in);

    if (MyFile.is_open())
    {

        string Line;
        sUser User;

        while (getline(MyFile, Line))
        {

            User = ConvertLinetoRecordUser(Line);
            if (User.Username == Username)
            {
                MyFile.close();
                return true;
            }

            vUser.push_back(User);
        }

        MyFile.close();
    }

    return false;
}

sUser ReadNewUser()
{
    sUser User;
    char AddOrNo;
    int Permission=0;

    cout << "Enter Username ? ";

    getline(cin >> ws, User.Username);

    while (UserExistsByUsername(User.Username, UserFileName))
    {
        cout << "\nUser with [" << User.Username << "] already exists, Enter another Username? ";
        getline(cin >> ws,User.Username);
    }

    cout << "Enter Password? ";
    getline(cin,User.Password);

    cout << "Do you wante to give All access ? Y/N";
    cin>>AddOrNo;

    if ('Y'==toupper(AddOrNo))
    {
        User.permission="-1";
    }
    else
    {
        cout << "Do you wante to give access to :\n";

        cout << "show Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|1);

        cout << "Add New Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|2);

        cout << "Delete Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|4);

        cout << "Update Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|8);

        cout << "Find Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|16);

        cout << "Transaction ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|32);

        cout << "Manage Users ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|64);

        User.permission=to_string(Permission);
    }

    return User;
}

vector<sClient> LoadCleintsDataFromFile(string FileName)
{

    vector<sClient> vClients;

    fstream MyFile;
    MyFile.open(FileName, ios::in);

    if (MyFile.is_open())
    {

        string Line;
        sClient Client;

        while (getline(MyFile, Line))
        {

            Client = ConvertLinetoRecord(Line);

            vClients.push_back(Client);
        }

        MyFile.close();
    }

    return vClients;
}

vector<sUser> LoadUserDataFromFile(string FileName)
{

    vector<sUser> vsUser;

    fstream MyFile;
    MyFile.open(FileName, ios::in);

    if (MyFile.is_open())
    {

        string Line;
        sUser User;

        while (getline(MyFile, Line))
        {

            User = ConvertLinetoRecordUser(Line);

            vsUser.push_back(User);
        }

        MyFile.close();
    }

    return vsUser;
}

void PrintClientRecordLine(sClient Client)
{

    cout << "| " << setw(15) << left << Client.AccountNumber;
    cout << "| " << setw(10) << left << Client.PinCode;
    cout << "| " << setw(40) << left << Client.Name;
    cout << "| " << setw(12) << left << Client.Phone;
    cout << "| " << setw(12) << left << Client.AccountBalance;
}

void PrintUserRecordLine(sUser user)
{

    cout << "| " << setw(15) << left << user.Username;
    cout << "| " << setw(10) << left << user.Password;
    cout << "| " << setw(40) << left << user.permission;
}

void PrintClientRecordBalanceLine(sClient Client)
{

    cout << "| " << setw(15) << left << Client.AccountNumber;
    cout << "| " << setw(40) << left << Client.Name;
    cout << "| " << setw(12) << left << Client.AccountBalance;
}

void ShowAllClientsScreen()
{

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);

    cout << "\n\t\t\t\t\tClient List (" << vClients.size() << ") Client(s).";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    cout << "| " << left << setw(15) << "Accout Number";
    cout << "| " << left << setw(10) << "Pin Code";
    cout << "| " << left << setw(40) << "Client Name";
    cout << "| " << left << setw(12) << "Phone";
    cout << "| " << left << setw(12) << "Balance";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    if (vClients.size() == 0)
        cout << "\t\t\t\tNo Clients Available In the System!";
    else

        for (sClient Client : vClients)
        {

            PrintClientRecordLine(Client);
            cout << endl;
        }

    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;
}

void ShowTotalBalances()
{

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);

    cout << "\n\t\t\t\t\tBalances List (" << vClients.size() << ") Client(s).";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    cout << "| " << left << setw(15) << "Accout Number";
    cout << "| " << left << setw(40) << "Client Name";
    cout << "| " << left << setw(12) << "Balance";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    double TotalBalances = 0;

    if (vClients.size() == 0)
        cout << "\t\t\t\tNo Clients Available In the System!";
    else

        for (sClient Client : vClients)
        {

            PrintClientRecordBalanceLine(Client);
            TotalBalances += Client.AccountBalance;

            cout << endl;
        }

    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;
    cout << "\t\t\t\t\t   Total Balances = " << TotalBalances;
}

void PrintClientCard(sClient Client)
{
    cout << "\nThe following are the client details:\n";
    cout << "-----------------------------------";
    cout << "\nAccout Number: " << Client.AccountNumber;
    cout << "\nPin Code     : " << Client.PinCode;
    cout << "\nName         : " << Client.Name;
    cout << "\nPhone        : " << Client.Phone;
    cout << "\nAccount Balance: " << Client.AccountBalance;
    cout << "\n-----------------------------------\n";
}

void PrintUserCard(sUser User)
{
    cout << "\nThe following are the User details:\n";
    cout << "-----------------------------------";
    cout << "\nUsername: " << User.Username;
    cout << "\nPassword     : " << User.Password;
    cout << "\npermission         : " << User.permission;
    cout << "\n-----------------------------------\n";
}

bool FindClientByAccountNumber(string AccountNumber, vector<sClient> vClients, sClient &Client)
{

    for (sClient C : vClients)
    {

        if (C.AccountNumber == AccountNumber)
        {
            Client = C;
            return true;
        }
    }
    return false;
}

sClient ChangeClientRecord(string AccountNumber)
{
    sClient Client;

    Client.AccountNumber = AccountNumber;

    cout << "\n\nEnter PinCode? ";
    getline(cin >> ws, Client.PinCode);

    cout << "Enter Name? ";
    getline(cin, Client.Name);

    cout << "Enter Phone? ";
    getline(cin, Client.Phone);

    cout << "Enter AccountBalance? ";
    cin >> Client.AccountBalance;

    return Client;
}

sUser ChangeUserRecord(string Username)
{
    sUser User;
    char AddOrNo;
    int Permission=0;

    User.Username=Username;

    cout << "Enter Password? ";
    getline(cin >> ws ,User.Password);

    cout << "Do you wante to give All access ? Y/N";
    cin>>AddOrNo;

    if ('Y'==toupper(AddOrNo))
    {
        User.permission="-1";
    }
    else
    {
        cout << "Do you wante to give access to :\n";

        cout << "show Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|1);

        cout << "Add New Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|2);

        cout << "Delete Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|4);

        cout << "Update Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|8);

        cout << "Find Client ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|16);

        cout << "Transaction ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|32);

        cout << "Manage Users ? Y/N ?";
        cin>>AddOrNo;
        if ('Y'==toupper(AddOrNo))
            Permission=(Permission|64);

        User.permission=to_string(Permission);
    }

    return User;
}

bool MarkClientForDeleteByAccountNumber(string AccountNumber, vector<sClient> &vClients)
{

    for (sClient &C : vClients)
    {

        if (C.AccountNumber == AccountNumber)
        {
            C.MarkForDelete = true;
            return true;
        }
    }

    return false;
}

bool MarkUserForDelete(string Username, vector<sUser> &vUser)
{

    for (sUser & C : vUser)
    {

        if (C.Username==Username )
        {
            C.MarkForDelete = true;
            return true;
        }
    }

    return false;
}

vector<sClient> SaveCleintsDataToFile(string FileName, vector<sClient> vClients)
{

    fstream MyFile;
    MyFile.open(FileName, ios::out);

    string DataLine;

    if (MyFile.is_open())
    {

        for (sClient C : vClients)
        {

            if (C.MarkForDelete == false)
            {

                DataLine = ConvertRecordToLine(C);
                MyFile << DataLine << endl;
            }
        }

        MyFile.close();
    }

    return vClients;
}

vector<sUser> SaveUserDataToFile(string FileName, vector<sUser> vUser)
{

    fstream MyFile;
    MyFile.open(FileName, ios::out);

    string DataLine;

    if (MyFile.is_open())
    {

        for (sUser C : vUser)
        {

            if (C.MarkForDelete == false)
            {

                DataLine = ConvertRecordUserToLine(C);
                MyFile << DataLine << endl;
            }
        }

        MyFile.close();
    }

    return vUser;
}

void AddDataLineToFile(string FileName, string stDataLine)
{
    fstream MyFile;
    MyFile.open(FileName, ios::out | ios::app);

    if (MyFile.is_open())
    {
        MyFile << stDataLine << endl;
        MyFile.close();
    }
}

void AddNewClient()
{
    sClient Client;
    Client = ReadNewClient();
    AddDataLineToFile(ClientsFileName, ConvertRecordToLine(Client));
}

void AddNewClients()
{
    char AddMore = 'Y';
    do
    {

        cout << "Adding New Client:\n\n";

        AddNewClient();
        cout << "\nClient Added Successfully, do you want to add more clients? Y/N? ";

        cin >> AddMore;

    } while (toupper(AddMore) == 'Y');
}

bool DeleteClientByAccountNumber(string AccountNumber, vector<sClient> &vClients)
{

    sClient Client;
    char Answer = 'n';

    if (FindClientByAccountNumber(AccountNumber, vClients, Client))
    {

        PrintClientCard(Client);

        cout << "\n\nAre you sure you want delete this client? y/n ? ";
        cin >> Answer;
        if (Answer == 'y' || Answer == 'Y')
        {
            MarkClientForDeleteByAccountNumber(AccountNumber, vClients);
            SaveCleintsDataToFile(ClientsFileName, vClients);

            vClients = LoadCleintsDataFromFile(ClientsFileName);

            cout << "\n\nClient Deleted Successfully.";
            return true;
        }
    }
    else
    {
        cout << "\nClient with Account Number (" << AccountNumber << ") is Not Found!";
        return false;
    }
}

bool DeleteUserByUsername(string Username, vector<sUser> &vUser)
{

    sUser User;
    char Answer = 'n';
    if (Username=="admin")
    {
        cout << "\nYou can not delete this User !!!!!!\n";
    }
    else
    {
        if (FindUserByUsername(UserFileName,vUser,Username,User))
        {

            PrintUserCard(User);

            cout << "\n\nAre you sure you want delete this client? y/n ? ";
            cin >> Answer;
            if (Answer == 'y' || Answer == 'Y')
            {
                MarkUserForDelete(Username, vUser);
                SaveUserDataToFile(UserFileName, vUser);
                
                vUser = LoadUserDataFromFile(UserFileName);

                cout << "\n\nUser Deleted Successfully.";
                return true;
            }
        }
        else
        {
            cout << "\nUser with Username (" << Username << ") is Not Found!";
            return false;
        }
    }
}

bool UpdateClientByAccountNumber(string AccountNumber, vector<sClient> &vClients)
{

    sClient Client;
    char Answer = 'n';

    if (FindClientByAccountNumber(AccountNumber, vClients, Client))
    {

        PrintClientCard(Client);
        cout << "\n\nAre you sure you want update this client? y/n ? ";
        cin >> Answer;
        if (Answer == 'y' || Answer == 'Y')
        {

            for (sClient &C : vClients)
            {
                if (C.AccountNumber == AccountNumber)
                {
                    C = ChangeClientRecord(AccountNumber);
                    break;
                }
            }

            SaveCleintsDataToFile(ClientsFileName, vClients);

            cout << "\n\nClient Updated Successfully.";
            return true;
        }
    }
    else
    {
        cout << "\nClient with Account Number (" << AccountNumber << ") is Not Found!";
        return false;
    }
}

bool UpdateUserByUsername(string Username,vector <sUser> vUser)
{
    sUser User;
    char Answer = 'n';
    if (Username=="admin")
    {
        cout << "\nYou na not update this User !!!!\n";
    }
    else
    {
        if (FindUserByUsername(UserFileName,vUser,Username,User))
        {

            PrintUserCard(User);
            cout << "\n\nAre you sure you want update this User? y/n ? ";
            cin >> Answer;
            if (Answer == 'y' || Answer == 'Y')
            {

                for (sUser &C : vUser)
                {
                    if (C.Username == Username)
                    {
                        C = ChangeUserRecord(Username);
                        break;
                    }
                }

                SaveUserDataToFile(UserFileName,vUser);

                cout << "\n\nUser Updated Successfully.";
                return true;
            }
        }
        else
        {
            cout << "\nUser with Username (" << Username << ") is Not Found!";
            return false;
        }
    }

}

bool DepositBalanceToClientByAccountNumber(string AccountNumber, double Amount, vector<sClient> &vClients)
{

    char Answer = 'n';

    cout << "\n\nAre you sure you want perfrom this transaction? y/n ? ";
    cin >> Answer;
    if (Answer == 'y' || Answer == 'Y')
    {

        for (sClient &C : vClients)
        {
            if (C.AccountNumber == AccountNumber)
            {
                C.AccountBalance += Amount;
                SaveCleintsDataToFile(ClientsFileName, vClients);
                cout << "\n\nDone Successfully. New balance is: " << C.AccountBalance;

                return true;
            }
        }

        return false;
    }
}

string ReadClientAccountNumber()
{
    string AccountNumber = "";

    cout << "\nPlease enter AccountNumber? ";
    cin >> AccountNumber;
    return AccountNumber;
}

string ReadUsername()
{
    string Username = "";

    cout << "\nPlease enter Username? ";
    cin >> Username;
    return Username;
}

void ShowDeleteClientScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tDelete Client Screen";
    cout << "\n-----------------------------------\n";

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);
    string AccountNumber = ReadClientAccountNumber();
    DeleteClientByAccountNumber(AccountNumber, vClients);
}

void ShowUpdateClientScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tUpdate Client Info Screen";
    cout << "\n-----------------------------------\n";

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);
    string AccountNumber = ReadClientAccountNumber();
    UpdateClientByAccountNumber(AccountNumber, vClients);
}

void ShowAddNewClientsScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tAdd New Clients Screen";
    cout << "\n-----------------------------------\n";

    AddNewClients();
}

void ShowFindClientScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tFind Client Screen";
    cout << "\n-----------------------------------\n";

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);
    sClient Client;
    string AccountNumber = ReadClientAccountNumber();
    if (FindClientByAccountNumber(AccountNumber, vClients, Client))
        PrintClientCard(Client);
    else
        cout << "\nClient with Account Number[" << AccountNumber << "] is not found!";
}

void ShowEndScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tProgram Ends :-)";
    cout << "\n-----------------------------------\n";
}

void ShowDepositScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tDeposit Screen";
    cout << "\n-----------------------------------\n";

    sClient Client;

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);
    string AccountNumber = ReadClientAccountNumber();

    while (!FindClientByAccountNumber(AccountNumber, vClients, Client))
    {
        cout << "\nClient with [" << AccountNumber << "] does not exist.\n";
        AccountNumber = ReadClientAccountNumber();
    }

    PrintClientCard(Client);

    double Amount = 0;
    cout << "\nPlease enter deposit amount? ";
    cin >> Amount;

    DepositBalanceToClientByAccountNumber(AccountNumber, Amount, vClients);
}

void ShowWithDrawScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tWithdraw Screen";
    cout << "\n-----------------------------------\n";

    sClient Client;

    vector<sClient> vClients = LoadCleintsDataFromFile(ClientsFileName);
    string AccountNumber = ReadClientAccountNumber();

    while (!FindClientByAccountNumber(AccountNumber, vClients, Client))
    {
        cout << "\nClient with [" << AccountNumber << "] does not exist.\n";
        AccountNumber = ReadClientAccountNumber();
    }

    PrintClientCard(Client);

    double Amount = 0;
    cout << "\nPlease enter withdraw amount? ";
    cin >> Amount;

    while (Amount > Client.AccountBalance)
    {
        cout << "\nAmount Exceeds the balance, you can withdraw up to : " << Client.AccountBalance << endl;
        cout << "Please enter another amount? ";
        cin >> Amount;
    }

    DepositBalanceToClientByAccountNumber(AccountNumber, Amount * -1, vClients);
}

void ShowTotalBalancesScreen()
{

    ShowTotalBalances();
}

void GoBackToMainMenue()
{
    cout << "\n\nPress any key to go back to Main Menue...";
    system("pause>0");
    ShowMainMenue();
}

void GoBackToManageUsers()
{
    cout << "\n\nPress any key to go back to Mabage Menue...";
    system("pause>0");
    ShowManageUsersScreen();
}

void GoBackToTransactionsMenue()
{
    cout << "\n\nPress any key to go back to Transactions Menue...";
    system("pause>0");
    ShowTransactionsMenue();
}

short ReadTransactionsMenueOption()
{
    cout << "Choose what do you want to do? [1 to 4]? ";
    short Choice = 0;
    cin >> Choice;

    return Choice;
}

void PerfromTranactionsMenueOption(enTransactionsMenueOptions TransactionMenueOption)
{
    switch (TransactionMenueOption)
    {
    case enTransactionsMenueOptions::eDeposit:
    {
        system("cls");
        ShowDepositScreen();
        GoBackToTransactionsMenue();
        break;
    }

    case enTransactionsMenueOptions::eWithdraw:
    {
        system("cls");
        ShowWithDrawScreen();
        GoBackToTransactionsMenue();
        break;
    }

    case enTransactionsMenueOptions::eShowTotalBalance:
    {
        system("cls");
        ShowTotalBalancesScreen();
        GoBackToTransactionsMenue();
        break;
    }

    case enTransactionsMenueOptions::eShowMainMenue:
    {
        ShowMainMenue();
        break;
    }
    }
}

void ShowTransactionsMenue()
{
    system("cls");
    cout << "===========================================\n";
    cout << "\t\tTransactions Menue Screen\n";
    cout << "===========================================\n";
    cout << "\t[1] Deposit.\n";
    cout << "\t[2] Withdraw.\n";
    cout << "\t[3] Total Balances.\n";
    cout << "\t[4] Main Menue.\n";
    cout << "===========================================\n";
    PerfromTranactionsMenueOption((enTransactionsMenueOptions)ReadTransactionsMenueOption());
}

short ReadOption(string st)
{
    cout << st;
    short Choice = 0;
    cin >> Choice;

    return Choice;
}

void ShowAllUsersScreen()
{

    vector<sUser> vUser = LoadUserDataFromFile(UserFileName);

    cout << "\n\t\t\t\t\tUser List (" << vUser.size() << ") user(s).";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    cout << "| " << left << setw(15) << "Username";
    cout << "| " << left << setw(10) << "Password ";
    cout << "| " << left << setw(40) << "permission";
    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;

    if (vUser.size() == 0)
        cout << "\t\t\t\tNo user Available In the System!";
    else

        for (sUser user : vUser)
        {

            PrintUserRecordLine(user);
            cout << endl;
        }

    cout << "\n_______________________________________________________";
    cout << "_________________________________________\n"
         << endl;
}

void AddNewUser()
{
    sUser User;
    User=ReadNewUser();
    AddDataLineToFile(UserFileName, ConvertRecordUserToLine(User));
}

void AddNewUsers()
{
    char AddMore = 'Y';
    do
    {

        cout << "Adding New User:\n\n";

        AddNewUser();
        cout << "\nUser Added Successfully, do you want to add more User? Y/N? ";

        cin >> AddMore;

    } while (toupper(AddMore) == 'Y');
}

void ShowAddNewUser()
{
    cout << "\n-----------------------------------\n";
    cout << "\tAdd New User Screen";
    cout << "\n-----------------------------------\n";

    AddNewUsers();
}

void ShowDeleteUserScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tDelete Client Screen";
    cout << "\n-----------------------------------\n";

    vector<sUser> vUser = LoadUserDataFromFile(UserFileName);
    string Username = ReadUsername();
    DeleteUserByUsername(Username, vUser);
}

void ShowUpdateUserScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tUpdate User Info Screen";
    cout << "\n-----------------------------------\n";

    vector<sUser> vUser = LoadUserDataFromFile(UserFileName);
    string UserName=ReadUsername();
    UpdateUserByUsername(UserName, vUser);

}

void ShowFindUserScreen()
{
    cout << "\n-----------------------------------\n";
    cout << "\tFind User Screen";
    cout << "\n-----------------------------------\n";

    vector<sUser> vUser = LoadUserDataFromFile(UserFileName);
    sUser User;
    string Username = ReadUsername();
    if (FindUserByUsername(UserFileName,vUser,Username,User))
        PrintUserCard(User);
    else
        cout << "\nUser with Userneme [" << Username << "] is not found!";
}

void PerfromManageUsersOption(enManageUsersOptions ManageUsersOptions)
{
    switch (ManageUsersOptions)
    {
    case enManageUsersOptions::eListUser:
        system("cls");
        ShowAllUsersScreen();
        GoBackToManageUsers();
        break;
    case enManageUsersOptions::eAddNewUser:
        system("cls");
        ShowAddNewUser();
        GoBackToManageUsers();
        break;
    case enManageUsersOptions::eDeleteUser:
        system("cls");
        ShowDeleteUserScreen();
        GoBackToManageUsers();
        break;
    case enManageUsersOptions::eUpdateUser:
        system("cls");
        ShowUpdateUserScreen();
        GoBackToManageUsers();
        break;
    case enManageUsersOptions::eFindUser:
        system("cls");
        ShowFindUserScreen();
        GoBackToManageUsers();
        break;
    case enManageUsersOptions::eMainMenue:
        system("cls");
        ShowMainMenue();
        break;
    }
}

void ShowManageUsersScreen()
{
    system("cls");
    cout << "===========================================\n";
    cout << "\tManger Users Menue Screen  \n";
    cout << "===========================================\n";
    cout << "\t[1] List Users.\n";
    cout << "\t[2] Add New User.\n";
    cout << "\t[3] Delete User.\n";
    cout << "\t[4] Update User.\n";
    cout << "\t[5] Find user.\n";
    cout << "\t[6] Main Menue.\n";
    cout << "===========================================\n";
    PerfromManageUsersOption((enManageUsersOptions)ReadOption("Choose what do you want to do? [1 to 6]? "));
}

void PerfromMainMenueOption(enMainMenueOptions MainMenueOption)
{
    switch (MainMenueOption)
    {
    case enMainMenueOptions::eListClients:
    {
        system("cls");
        int a = stoi(User.permission);
        if ((a & enPermission::PListClients) != 0)
        {
            ShowAllClientsScreen();
            GoBackToMainMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }
        break;
    }
    case enMainMenueOptions::eAddNewClient:
        system("cls");

        if ((stoi(User.permission) & enPermission::PAddNewClients) != 0)
        {
            ShowAddNewClientsScreen();
            GoBackToMainMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }

        break;

    case enMainMenueOptions::eDeleteClient:
        system("cls");

        if ((stoi(User.permission) & enPermission::PDeleteClients) != 0)
        {
            ShowDeleteClientScreen();
            GoBackToMainMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }
        break;

    case enMainMenueOptions::eUpdateClient:
        system("cls");

        if ((stoi(User.permission) & enPermission::PUpdateClients) != 0)
        {
            ShowUpdateClientScreen();
            GoBackToMainMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            GoBackToMainMenue();
            cout << "===========================================\n";
        }

        break;

    case enMainMenueOptions::eFindClient:
        system("cls");

        if ((stoi(User.permission) & enPermission::PFindClients) != 0)
        {
            ShowFindClientScreen();
            GoBackToMainMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }

        break;

    case enMainMenueOptions::eShowTransactionsMenue:
        system("cls");

        if ((stoi(User.permission) & enPermission::PTransactions) != 0)
        {
            ShowTransactionsMenue();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You don't have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }

        break;

    case enMainMenueOptions::eManageUsers:
        system("cls");

        if ((stoi(User.permission) & enPermission::PManageUsers) != 0)
        {
            ShowManageUsersScreen();
        }
        else
        {
            cout << "===========================================\n";
            cout << "You dont have a permission for this !!\n";
            cout << "===========================================\n";
            GoBackToMainMenue();
        }

        break;

    case enMainMenueOptions::eLogout:
        system("cls");
        Login();
        break;
    }
}

void ShowMainMenue()
{
    system("cls");
    cout << "===========================================\n";
    cout << "\t\tMain Menue Screen\n";
    cout << "===========================================\n";
    cout << "\t[1] Show Client List.\n";
    cout << "\t[2] Add New Client.\n";
    cout << "\t[3] Delete Client.\n";
    cout << "\t[4] Update Client Info.\n";
    cout << "\t[5] Find Client.\n";
    cout << "\t[6] Transactions.\n";
    cout << "\t[7] Manage Users.\n";
    cout << "\t[8] Logout .\n";
    cout << "===========================================\n";
    PerfromMainMenueOption((enMainMenueOptions)ReadOption("Choose what do you want to do? [1 to 8]? "));
}

bool FindUserByUsernameAndPassword(string FileName, vector<sUser> vUsers, string Username, string Password, sUser &user)
{
    for (sUser C : vUsers)
    {

        if (C.Username == Username && C.Password == Password)
        {
            user = C;
            return true;
        }
    }
    return false;
}

sUser ReadUserInfo()
{
    vector<sUser> vUsers = LoadUserDataFromFile(UserFileName);
    sUser User;
    string Username, Password;

ReadInfo:
    cout << "Enter Username : ";
    getline(cin >> ws, Username);
    cout << "Enter Password : ";
    getline(cin >> ws, Password);

    if (!FindUserByUsernameAndPassword(UserFileName, vUsers, Username, Password, User))
    {
        cout << "===========================================\n";
        cout << "Username / Password False !!!!!\n";
        cout << "===========================================\n";
        goto ReadInfo;
    }

    return User;
}

void ShowLoginScreen()
{
    cout << "===========================================\n";
    cout << "\t\tLogin Screen \n";
    cout << "===========================================\n";
    User = ReadUserInfo();
}

void Login()
{
    system("cls");
    ShowLoginScreen();
    ShowMainMenue();
    system("pause>0");
}

int main()
{
    Login();

    return 0;
}