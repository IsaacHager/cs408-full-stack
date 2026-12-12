import { Outlet } from 'react-router-dom';
import '../App.css';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import Footer from '../components/Footer';

function Layout() {
    return (
        <div className="flex flex-col md:flex-row min-h-screen w-full max-w-full overflow-x-hidden">
            <Sidebar />
            <div className="flex-1 min-w-0 flex flex-col relative w-full dotted-grid pb-16 md:pb-0">
                <Header />
                <main className="flex-1 min-w-0 w-full flex items-center justify-center -mt-18">
                    <Outlet />
                </main>
                <Footer />
            </div>
        </div>
    );
}

export default Layout;