# CanvasDesk

Canvas companion app designed to manage in-progress assignments. Provides tools
to help students work on drafts, including a search table for all assignments,
a ToDo list manager, a submission helper, and a page to collect references.

**Stack:** MongoDB, ExpressJS, ReactJS, NodeJS, TailwindCSS Python 3, nginx on AWS EC2 (Ubuntu).

## Pages

|||
|---|---|
| `Profile` | Reached by clicking the account icon, the profile page is used primarily to allow a user to connect their Canvas via an API Token.  |
| `Search` | Contains a table that lists all assignments found for your favorited Canvas courses. Supports searching in any column and sorting by most columns. Create a draft from any assignment. |
| `All Drafts` | Lists all drafts currently tracked by the user, including ones that have been submitted. Shows progress according to ToDo list and allows opening a draft's Draft Specifics page. |
| `Draft Specifics` | Not seen on the navigation sidebar, this page contains information about a specific draft. It can be reached through the Search or All Draft pages. It provides access to the draft's ToDo list, the Canvas assignment information for the draft - including collected resources scraped from the assignment description - and a collection of files tracked by the draft, with the option to add or remove files. |
| `ToDo List` | Shows the master ToDo list, comprised of ToDo lists from all open drafts, sorted by priority. Any draf ToDo list can be opened in an inspector on the right for more options. ToDo lists can be auto-prioritized. |
| `Submit` | Allows a user to select a draft for submission, so that draft files can be added to the submission box, along with other necessary files, and the associated assignment on Canvas will be submitted with the attatched files. |
| `Pinboard` | Provides a space for a user to collect any resources they may need to reference while working on an assignment. Resources can be opened in moveable, resizeable, tabbable windows and placed on the page as the user sees fit. Resources include a calculator, ToDo list from any draft, and files from any draft. Plaintext and markdown files support file editing. |
| `Courses` | CanvasDesk only tracks courses favorited on Canvas. The courses page shows the user all favorited courses and allows unfavoriting and favoriting courses to custoimize tracked courses. There are also tool buttons for performing actions on selected courses. |

## Clone and Run Locally

1. Clone the repository to your machine:
    ```
    git clone https://github.com/IsaacHager/cs408-full-stack.git 
    cd cs408-full-stack
    ```
1. Install dependencies, setup, and start:
    ```
    ./start.sh
    ```
1. Open the port indicated in the last line of console output (e.g. `Server listening on port 3000`):
    ```
    http://localhost:3000
    ```

The start script `./start.sh` generates all essential env fields. By default, the app runs on a
local Mongo in-memory server. If you have a MongoDB Atlas cluster you would like to connect to, you
must do that manually. Navigate to the .env file in the root of the repository. Locate the field
`MONGODB_URI` and paste your Atlas URI in place of the `<ATLAS_URI>` placeholder text. Run `./start.sh`
again to start the app with a connection to your Atlas cluster. If you do not know how to ge the
connection URI, see `Configure MongoDB Atlas` below. Instead of **Public IPv4 address**, use your
device IP.

## Deploy to AWS EC2

1. Obtain an SSH key and an AWS instance Public IP:
    - When creating your EC2 instance, you will be given an SSH key (a `.pem` file). Save this somewhere secure
    - Navigate to your AWS EC2 page and find your instance
    - Copy your `Public IPv4 address` and save it for later
    - It is a good idea to set up an elastic IP so that this does not change on reboot:
        - Navigate to the **Elastic IPs** page under **Network & Security**
        - Click **Allocate Elastic IP address**
        - Click **Allocate**
        - Right click the new elastic IP
        - Click **Associate Elastic IP address**
        - In the **Instance** field, select your instance
        - Click **Associate**
        - Navigate to your instances and verify that the `Public IPv4 address` matches the new elastic IP
1. Configure EC2
    - Select your EC2 instance
    - Click the **Security** tab at the bottom
    - Click the link under **Security groups**
    - In the **Inbound** rules tab, click **Edit inbound rules**
    - Configure 2 inbound rules:
        - Type: HTTP, Protocol: TCP, Port range: 80, Source: **Anywhere-IPv4**
        - Type: SSH, Protocol: TCP, Port range: 22, Source: **My IP**
1. Configure MongoDB Atlas
    - Log in to MongoDB Atlas
    - In the left sidebar under **Security**, click **Database & Network Access**
    - Under **Network Access**, click **IP Access List**
    - Click **ADD IP ADDRESS**
    - Paste your EC2 instance's **Public IPv4 address** into the **Access List Entry** field
    - Click **Confirm**
    - In the left sidebar under **Database**, click **Clusters**
    - Click **Connect** on your cluster
    - Click the first option **Drivers and Client Libraries**
    - Copy the provided URI connection string
        - Replace the `<db_password>` placeholder with your password
        - Append your desired database name to the end of the string
1. Copy the deploy folder to the EC2 server and run the setup script:
    ``` 
    scp -i ~/path/to/your-key.pem -r deploy ubuntu@<PUBLIC-IP>:~
    ssh -i ~/path/to/your-key.pem ubuntu@<PUBLIC-IP>
    sudo bash ./deploy/setup-ec2.sh
    ```
    You will also need to manually configure the env file on the EC2 instance, as the deploy
    script intentionally does not copy env information. (Never share your env file)
    - Generate an encryption key
    ```
    openssl rand -hex 32
    ```
    - Copy the console output
    - Open `.env` and add necessary fields
    ```
    sudo nano /opt/canvas-desk/.env
    ```
    - Add the following fields (make sure the placeholder values have the proper data)
    ```
    MONGODB_URI=<Atlas connection uri>
    ENCRYPTION_KEY=<Generated encryption key>
    ```
    - Save with `CTRL+O`, `Enter`, `Ctrl+X`
    - Exit SSH session
1. Deploy from local device (from project root)
    ```
    ./deploy/deploy.sh -h <EC2_PUBLIC_IP> -i ~/path/to/your-key.pem
    ```
    Wait for tests to run, files to be copied, and dependencies to be installed on EC2, then
    watch for success message and open the IP in your browser.

The app should now be running on a service on the EC2 instance, so it will survive reboot.

If the success message does not appear, your EC2 instance may be too small for the files
to copy over. You will need to create a swapfile on your EC2 instance.
```
ssh -i ~/path/to/your-key.pem ubuntu@<PUBLIC-IP>
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```
If the swapfile was successfully created, you should see a table with a column for `Swap`
with 2.0Gi of free space. Exit the SSH session and attempt to deploy again.

## Running Tests

If you would like to run tests on your own, there are several options. CanvasDesk tests are
separated into 3 suites: *server*, *client*, and *e2e*. You can run each of these individually,
or all 3 suites at once.

The basic command for running tests is:
```
npm run test
```

If you would like to only run one of the tests, specify with `:<suite>`, e.g.:
```
npm run test:e2e
```

## Contribution Ideas

- The app is currently not optimized for mobile. Add styling changes and minimal functional changes to allow easy mobiile use.
- The app currently supports a limited number of filetypes for previewing, and even less for editing. Add support for more filetypes.
- The app currently has no way of natively tracking notes for a draft, which could be helpful. Add a note feature.
- The app currently has no visual customization options. Add preference settings like dark or light mode.
- The app currently has no way to add a profile picture. Replace the generic account icon with an optional user-provided image.
